import { describe, it, after } from 'node:test';
import { Type } from '@google/genai';
import {
  geminiSchemaToJsonSchema,
  extractJsonFromAiText,
  generateWithFallback,
  extractDocumentText,
} from '../serverAi.ts';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import {
  parseRoute,
  pathForViewAndMode,
  pathForAuthMode,
  sanitizeInternalNextPath,
} from '../utils/router.ts';
import { safeHttpUrl } from '../services/tokenClient.ts';
import { parseZoomLink } from '../services/zoomService.ts';
import { getOfflineTranslation, getBatchOfflineTranslations } from '../services/offlineService.ts';
import {
  getOrCreateWallet,
  consumeTokens,
  creditPurchasedTokens,
  createContractRecord,
  signPublicContract,
  deleteContractRecord,
  createContactInquiry,
  listRecentPlatformActivity,
} from '../serverDb.ts';

const testIds = {
  userIds: [] as string[],
  contractIds: [] as string[],
  inquiryIds: [] as string[],
};

after(() => {
  try {
    const db = new DatabaseSync(path.join(process.cwd(), '.data', 'olho.db'));
    for (const cid of testIds.contractIds) {
      db.prepare('DELETE FROM contract_events WHERE contract_id = ?').run(cid);
      db.prepare('DELETE FROM contracts WHERE id = ?').run(cid);
    }
    for (const uid of testIds.userIds) {
      db.prepare('DELETE FROM token_transactions WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM user_token_accounts WHERE user_id = ?').run(uid);
    }
    for (const iid of testIds.inquiryIds) {
      db.prepare('DELETE FROM contact_inquiries WHERE id = ?').run(iid);
    }
  } catch {
    // ignore cleanup failure
  }
});

describe('URL & link sanitization', () => {
  it('blocks unsafe schemes and protocol-relative URLs', () => {
    assert.equal(safeHttpUrl('javascript:alert(1)'), null);
    assert.equal(safeHttpUrl('data:text/html,<script>alert(1)</script>'), null);
    assert.equal(safeHttpUrl('//evil.example/path', true), null);
    assert.equal(safeHttpUrl('/relative/path', false), null);
    assert.equal(safeHttpUrl('', true), null);
  });

  it('allows valid http/https URLs and explicit relative paths when enabled', () => {
    assert.equal(safeHttpUrl('https://olho.ai/reports?id=1'), 'https://olho.ai/reports?id=1');
    assert.equal(safeHttpUrl('http://example.com/a'), 'http://example.com/a');
    assert.equal(safeHttpUrl('/?eval_report_token=abc', true), '/?eval_report_token=abc');
  });

  it('parses valid Zoom links and rejects spoofs', () => {
    const valid = parseZoomLink('https://us02web.zoom.us/j/987654321?pwd=secret');
    assert.ok(valid);
    assert.equal(valid.meetingId, '987654321');
    assert.equal(valid.passcode, 'secret');
    assert.equal(parseZoomLink('https://evil-zoom.example.com/j/123'), null);
    assert.equal(parseZoomLink('javascript:alert(1)'), null);
  });
});

describe('Offline translation service', () => {
  it('translates bundled Swahili and Yoruba phrases', async () => {
    const sw = getOfflineTranslation('thank you', 'en', 'sw');
    assert.equal(sw.culturallyAwareTranslation, 'asante');

    const batch = await getBatchOfflineTranslations(['hello', 'goodbye'], 'en', 'yo');
    assert.equal(batch.length, 2);
    assert.equal(batch[0].culturallyAwareTranslation, 'bawo ni');
    assert.equal(batch[1].culturallyAwareTranslation, 'odigba');
  });

  it('handles unsupported offline pairs gracefully', () => {
    const res = getOfflineTranslation('hello', 'en', 'am');
    assert.match(res.directTranslation, /not available/i);
  });
});

describe('Server DB wallets, contracts, and activity', () => {
  it('enforces monthly balance, deducts tokens, prevents overdraft, and credits idempotently', () => {
    const uid = `test-user-${crypto.randomBytes(6).toString('hex')}`;
    testIds.userIds.push(uid);

    const initial = getOrCreateWallet(uid, `${uid}@example.com`);
    assert.equal(initial.availableTokens, 1000);

    const spend = consumeTokens(uid, `${uid}@example.com`, 15, 'Unit test translation');
    assert.equal(spend.ok, true);
    if (spend.ok) {
      assert.equal(spend.tokensCharged, 15);
      assert.equal(spend.wallet.availableTokens, 985);
    }

    const overdraft = consumeTokens(uid, `${uid}@example.com`, 5000, 'Should fail');
    assert.equal(overdraft.ok, false);

    const extRef = `test_topup_${crypto.randomBytes(6).toString('hex')}`;
    const topup1 = creditPurchasedTokens({
      userId: uid,
      email: `${uid}@example.com`,
      tokens: 100,
      amountUsdCents: 89,
      provider: 'stripe',
      externalRef: extRef,
      description: 'Test pack',
    });
    assert.equal(topup1.alreadyProcessed, false);
    assert.equal(topup1.wallet.availableTokens, 1085);

    const topup2 = creditPurchasedTokens({
      userId: uid,
      email: `${uid}@example.com`,
      tokens: 100,
      amountUsdCents: 89,
      provider: 'stripe',
      externalRef: extRef,
      description: 'Duplicate callback',
    });
    assert.equal(topup2.alreadyProcessed, true);
    assert.equal(topup2.wallet.availableTokens, 1085);
  });

  it('validates contract signatures and rejects double signing', () => {
    const uid = `test-contract-owner-${crypto.randomBytes(4).toString('hex')}`;
    const contract = createContractRecord({
      userId: uid,
      ownerEmail: 'counsel@olho.ai',
      title: 'Test Pan-African Services Agreement',
      contractType: 'MSA',
      jurisdictionCode: 'KE',
      jurisdictionName: 'Kenya',
      governingLaw: 'Laws of Kenya',
      language: 'English',
      currency: 'USD',
      counterpartyName: 'Nairobi Partner Ltd',
      counterpartyEmail: 'legal@partner.ke',
    });
    testIds.contractIds.push(contract.id);
    assert.ok(contract.shareToken);

    const unsafeSig = signPublicContract({
      token: contract.shareToken!,
      signerName: 'Jane Doe',
      signatureData: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    });
    assert.equal(unsafeSig.ok, false);
    if (!unsafeSig.ok) {
      assert.equal(unsafeSig.status, 400);
    }

    const validSig = signPublicContract({
      token: contract.shareToken!,
      signerName: 'Jane Doe',
      signerTitle: 'General Counsel',
      signatureData: 'typed:Jane Doe',
    });
    assert.equal(validSig.ok, true);
    if (validSig.ok) {
      assert.equal(validSig.contract.status, 'signed');
    }

    const secondSig = signPublicContract({
      token: contract.shareToken!,
      signerName: 'Someone Else',
      signatureData: 'typed:Someone Else',
    });
    assert.equal(secondSig.ok, false);
    if (!secondSig.ok) {
      assert.equal(secondSig.status, 409);
    }

    assert.equal(deleteContractRecord(uid, contract.id), true);
  });

  it('persists contact inquiries and surfaces real entries in platform activity', () => {
    const inq = createContactInquiry({
      name: 'Test Lead',
      company: 'Kigali Labs',
      email: 'lead@kigalilabs.example',
      message: 'Enterprise localization rollout inquiry.',
    });
    testIds.inquiryIds.push(inq.id);

    const events = listRecentPlatformActivity(20);
    assert.ok(events.some((e) => e.id === `inq-${inq.id}`));
  });
});

describe('Multi-provider AI router & fallback', () => {
  it('converts Gemini responseSchema types to standard JSON Schema and unwraps arrays', () => {
    const schema = geminiSchemaToJsonSchema({
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { name: { type: Type.STRING }, score: { type: Type.INTEGER } },
        required: ['name'],
      },
    });
    assert.equal(schema.type, 'array');
    assert.equal(schema.items.type, 'object');
    assert.equal(schema.items.properties.score.type, 'integer');

    const unwrapped = JSON.parse(extractJsonFromAiText('```json\n{"items":[{"name":"Test"}]}\n```', true));
    assert.ok(Array.isArray(unwrapped));
    assert.equal(unwrapped[0].name, 'Test');
  });

  it('automatically fails over across DeepSeek, Kimi, OpenAI, and OpenRouter when earlier providers fail', async () => {
    const prevEnv = {
      GEMINI_API_KEY: process.env.GEMINI_API_KEY,
      DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
      KIMI_API_KEY: process.env.KIMI_API_KEY,
      OPENAI_API_KEY: process.env.OPENAI_API_KEY,
      OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    };
    const origFetch = globalThis.fetch;

    try {
      delete process.env.GEMINI_API_KEY;
      process.env.DEEPSEEK_API_KEY = 'deepseek-test-key';
      process.env.KIMI_API_KEY = 'kimi-test-key';
      process.env.OPENAI_API_KEY = 'openai-test-key';
      process.env.OPENROUTER_API_KEY = 'openrouter-test-key';

      const calledUrls: string[] = [];
      globalThis.fetch = (async (url: any) => {
        const u = String(url);
        calledUrls.push(u);
        if (u.includes('deepseek')) {
          return new Response(JSON.stringify({ error: { message: 'DeepSeek busy' } }), { status: 429 });
        }
        if (u.includes('moonshot')) {
          return new Response(JSON.stringify({ error: { message: 'Kimi unavailable' } }), { status: 401 });
        }
        if (u.includes('api.openai.com')) {
          return new Response(JSON.stringify({ error: { message: 'OpenAI rate limit' } }), { status: 429 });
        }
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify({ directTranslation: 'Jambo', culturallyAwareTranslation: 'Habari' }) } }],
            usage: { prompt_tokens: 10, completion_tokens: 12 },
          }),
          { status: 200 }
        );
      }) as typeof fetch;

      const res = await generateWithFallback({
        prompt: 'Translate Hello',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            directTranslation: { type: Type.STRING },
            culturallyAwareTranslation: { type: Type.STRING },
          },
        },
      });

      assert.equal(res.provider, 'openrouter');
      assert.equal(JSON.parse(res.text).culturallyAwareTranslation, 'Habari');
      assert.ok(calledUrls.some((u) => u.includes('deepseek')));
      assert.ok(calledUrls.some((u) => u.includes('moonshot')));
      assert.ok(calledUrls.some((u) => u.includes('api.openai.com')));
      assert.ok(calledUrls.some((u) => u.includes('openrouter.ai')));

      // Now verify billing/402/401 cooldown skips previously failed providers on subsequent call
      process.env.DEEPSEEK_API_KEY = 'deepseek-cooldown-key';
      process.env.KIMI_API_KEY = 'kimi-cooldown-key';
      process.env.OPENAI_API_KEY = 'openai-cooldown-key';
      const firstPassCalls: string[] = [];
      const secondPassCalls: string[] = [];
      let pass = 1;
      globalThis.fetch = (async (url: any) => {
        const u = String(url);
        (pass === 1 ? firstPassCalls : secondPassCalls).push(u);
        if (u.includes('deepseek')) {
          return new Response(JSON.stringify({ error: { message: 'Insufficient Balance' } }), { status: 402 });
        }
        if (u.includes('moonshot')) {
          return new Response(JSON.stringify({ error: { message: 'Account suspended due to insufficient balance' } }), { status: 429 });
        }
        if (u.includes('api.openai.com')) {
          return new Response(JSON.stringify({ error: { message: 'You have no credits remaining.' } }), { status: 429 });
        }
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify({ directTranslation: 'Jambo', culturallyAwareTranslation: 'Sawa' }) } }],
          }),
          { status: 200 }
        );
      }) as typeof fetch;

      await generateWithFallback({ prompt: 'First pass', expectJson: true });
      pass = 2;
      const res2 = await generateWithFallback({ prompt: 'Second pass', expectJson: true });
      assert.equal(res2.provider, 'openrouter');
      assert.ok(firstPassCalls.some((u) => u.includes('deepseek')));
      assert.equal(secondPassCalls.some((u) => u.includes('deepseek')), false);
      assert.equal(secondPassCalls.some((u) => u.includes('moonshot')), false);
      assert.equal(secondPassCalls.some((u) => u.includes('api.openai.com')), false);
    } finally {
      globalThis.fetch = origFetch;
      for (const [k, v] of Object.entries(prevEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
});

function buildMinimalZip(entries: Array<{ name: string; content: string }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const dataBuf = Buffer.from(entry.content, 'utf8');

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(0, 14);
    localHeader.writeUInt32LE(dataBuf.length, 18);
    localHeader.writeUInt32LE(dataBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    const localRecord = Buffer.concat([localHeader, nameBuf, dataBuf]);
    localParts.push(localRecord);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(0, 16);
    centralHeader.writeUInt32LE(dataBuf.length, 20);
    centralHeader.writeUInt32LE(dataBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(Buffer.concat([centralHeader, nameBuf]));
    offset += localRecord.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

describe('Client URL router & auth redirect helpers', () => {
  it('parses landing, auth, and workspace routes and blocks open redirects', () => {
    const about = parseRoute('/about');
    assert.equal(about.kind, 'landing');
    if (about.kind === 'landing') assert.equal(about.view, 'about');

    const studio = parseRoute('/studio');
    assert.equal(studio.kind, 'app');
    if (studio.kind === 'app') {
      assert.equal(studio.view, 'chat');
      assert.equal(studio.mode, 'studio');
    }

    const meetings = parseRoute('/meetings');
    assert.equal(meetings.kind, 'app');
    if (meetings.kind === 'app') assert.equal(meetings.mode, 'meetings');

    const auth = parseRoute('/signin', '?next=%2Fcontracts');
    assert.equal(auth.kind, 'auth');
    if (auth.kind === 'auth') assert.equal(auth.next, '/contracts');

    assert.equal(sanitizeInternalNextPath('//evil.example/phish'), null);
    assert.equal(sanitizeInternalNextPath('https://evil.example'), null);
    assert.equal(sanitizeInternalNextPath('/documents?tab=1'), '/documents?tab=1');

    assert.equal(pathForAuthMode('signin', '/contracts'), '/signin?next=%2Fcontracts');
    assert.equal(pathForViewAndMode('docAnalyzer', 'studio'), '/documents');
    assert.equal(pathForViewAndMode('chat', 'email'), '/email');
  });
});

describe('Localization Studio document extraction (PDF / Word)', () => {
  it('extracts text from .docx, RTF .doc, and PDF files', async () => {
    const docxZip = buildMinimalZip([
      {
        name: '[Content_Types].xml',
        content:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
          '</Types>',
      },
      {
        name: '_rels/.rels',
        content:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
          '</Relationships>',
      },
      {
        name: 'word/document.xml',
        content:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
          '<w:body><w:p><w:r><w:t>Pan-African Fintech Launch Brief</w:t></w:r></w:p></w:body>' +
          '</w:document>',
      },
    ]);

    const docxOut = await extractDocumentText({
      name: 'brief.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      data: docxZip.toString('base64'),
    });
    assert.equal(docxOut.format, 'docx');
    assert.match(docxOut.text, /Pan-African Fintech Launch Brief/);

    const rtfOut = await extractDocumentText({
      name: 'legacy.doc',
      mimeType: 'application/msword',
      data: Buffer.from('{\\rtf1\\ansi{\\fonttbl\\f0 Arial;} Welcome to Olho AI Studio\\par Next market Nairobi.}', 'utf8').toString('base64'),
    });
    assert.equal(rtfOut.format, 'doc');
    assert.match(rtfOut.text, /Welcome to Olho AI Studio/);

    const pdfOut = await extractDocumentText({
      name: 'campaign.pdf',
      mimeType: 'application/pdf',
      data: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nstream\nBT (Cross-Border Payment Notice for Lagos) Tj ET\nendstream\n%%EOF', 'latin1').toString('base64'),
    });
    assert.equal(pdfOut.format, 'pdf');
    assert.match(pdfOut.text, /Cross-Border Payment Notice for Lagos/);
  });
});
