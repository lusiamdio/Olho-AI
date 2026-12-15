import { describe, it } from 'node:test';
import { Type } from '@google/genai';
import {
  geminiSchemaToJsonSchema,
  extractJsonFromAiText,
  generateWithFallback,
  extractDocumentText,
} from '../serverAi.ts';
import { getAuthgearConfig, createAuthgearAdminJwt } from '../serverAuthgear.ts';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  parseRoute,
  pathForViewAndMode,
  pathForAuthMode,
  sanitizeInternalNextPath,
} from '../utils/router.ts';
import { safeHttpUrl } from '../services/tokenClient.ts';
import { parseZoomLink } from '../services/zoomService.ts';
import { getOfflineTranslation, getBatchOfflineTranslations } from '../services/offlineService.ts';
import { isSupabaseConfigured } from '../supabaseClient.ts';
import {
  getSupabaseConfig,
  getOrCreateWalletPg,
  consumeTokensPg,
  creditPurchasedTokensPg,
} from '../serverPgWallet.ts';
import {
  requirePersistentSecret,
  encryptAtRest,
  checkSharedRateLimit,
  createIntegrationWebhook,
  getRawWebhookForTest,
  deleteIntegrationWebhook,
  createContractRecord,
  createContractSigningOtp,
  signPublicContract,
  deleteContractRecord,
  createContactInquiry,
  listRecentPlatformActivity,
} from '../serverDb.ts';
import { sha256Bytes, solvePowChallenge, verifyPowSolution } from '../utils/pow.ts';

function createInMemoryPostgrestMock() {
  const tables: Record<string, Array<Record<string, any>>> = {
    integration_webhooks: [],
    contracts: [],
    contract_events: [],
    contract_signing_otps: [],
    contract_unique_views: [],
    contact_inquiries: [],
    eval_runs: [],
    research_pipeline_runs: [],
  };
  let monthlyRemaining = 1000;
  let purchasedTokens = 0;
  const seenExternalRefs = new Set<string>();

  const rateBuckets = new Map<string, { count: number; expiresAt: number }>();

  function matchesFilter(row: Record<string, any>, key: string, expr: string): boolean {
    if (expr === 'is.null') return row[key] === null || row[key] === undefined;
    if (expr === 'not.is.null') return row[key] !== null && row[key] !== undefined;
    if (expr.startsWith('in.(') && expr.endsWith(')')) {
      const allowed = expr
        .slice(4, -1)
        .split(',')
        .map((v) => v.trim().replace(/^"|"$/g, ''));
      return allowed.includes(String(row[key] ?? ''));
    }
    if (expr.startsWith('eq.')) {
      const target = expr.slice(3);
      if (target === 'true') return row[key] === true;
      if (target === 'false') return row[key] === false;
      return String(row[key] ?? '') === target;
    }
    if (expr.startsWith('neq.')) {
      return String(row[key] ?? '') !== expr.slice(4);
    }
    return true;
  }

  function applyQuery(table: string, searchParams: URLSearchParams) {
    let rows = [...(tables[table] || [])];
    for (const [key, val] of searchParams.entries()) {
      if (key === 'select' || key === 'order' || key === 'limit' || key === 'offset' || key === 'on_conflict') continue;
      rows = rows.filter((r) => matchesFilter(r, key, val));
    }
    const order = searchParams.get('order');
    if (order) {
      const [col, dir] = order.split('.');
      rows.sort((a, b) => {
        const av = String(a[col] ?? '');
        const bv = String(b[col] ?? '');
        return dir === 'desc' ? bv.localeCompare(av) : av.localeCompare(bv);
      });
    }
    const limit = Number(searchParams.get('limit'));
    if (Number.isFinite(limit) && limit > 0) {
      rows = rows.slice(0, limit);
    }
    return rows;
  }

  const handler: typeof fetch = (async (input: any, init?: RequestInit) => {
    const parsedUrl = new URL(String(input));
    const method = (init?.method || 'GET').toUpperCase();
    const body = init?.body ? JSON.parse(String(init.body)) : null;

    if (parsedUrl.pathname.startsWith('/rest/v1/rpc/')) {
      const fnName = parsedUrl.pathname.replace('/rest/v1/rpc/', '');
      const snapshot = () => ({
        userId: body.p_user_id,
        email: body.p_email || null,
        plan: purchasedTokens > 0 ? 'Pro Tokens' : 'Free',
        monthlyFreeAllowance: 1000,
        monthlyFreeRemaining: monthlyRemaining,
        monthlyPeriod: '2026-12',
        purchasedTokens,
        availableTokens: monthlyRemaining + purchasedTokens,
        totalTokensConsumed: 1000 - monthlyRemaining,
        totalRequests: 1,
        updatedAt: new Date().toISOString(),
      });

      if (fnName === 'olho_get_or_create_wallet') {
        return new Response(JSON.stringify(snapshot()), { status: 200 });
      }
      if (fnName === 'olho_consume_tokens') {
        assert.ok(String(body.p_external_ref || '').trim().length > 0);
        if (seenExternalRefs.has(body.p_external_ref)) {
          return new Response(
            JSON.stringify({ ok: true, tokensCharged: body.p_cost, alreadyProcessed: true, wallet: snapshot() }),
            { status: 200 }
          );
        }
        if (monthlyRemaining + purchasedTokens < body.p_cost) {
          return new Response(
            JSON.stringify({ ok: false, tokensRequired: body.p_cost, wallet: snapshot() }),
            { status: 200 }
          );
        }
        seenExternalRefs.add(body.p_external_ref);
        monthlyRemaining -= body.p_cost;
        return new Response(
          JSON.stringify({ ok: true, tokensCharged: body.p_cost, alreadyProcessed: false, wallet: snapshot() }),
          { status: 200 }
        );
      }
      if (fnName === 'olho_credit_purchased_tokens') {
        assert.ok(String(body.p_external_ref || '').trim().length > 0);
        if (seenExternalRefs.has(body.p_external_ref)) {
          return new Response(JSON.stringify({ alreadyProcessed: true, wallet: snapshot() }), { status: 200 });
        }
        seenExternalRefs.add(body.p_external_ref);
        purchasedTokens += Number(body.p_tokens || 0);
        return new Response(JSON.stringify({ alreadyProcessed: false, wallet: snapshot() }), { status: 200 });
      }
      if (fnName === 'olho_check_rate_limit') {
        const bKey = String(body.p_bucket_key || '');
        const maxReq = Math.max(1, Number(body.p_max_requests || 1));
        const winMs = Math.max(1000, Number(body.p_window_ms || 60000));
        const now = Date.now();
        let entry = rateBuckets.get(bKey);
        if (!entry || entry.expiresAt <= now) {
          entry = { count: 1, expiresAt: now + winMs };
        } else {
          entry.count += 1;
        }
        rateBuckets.set(bKey, entry);
        const allowed = entry.count <= maxReq;
        return new Response(
          JSON.stringify({
            allowed,
            remaining: Math.max(0, maxReq - entry.count),
            retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((entry.expiresAt - now) / 1000)),
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ error: `Unexpected RPC ${fnName}` }), { status: 404 });
    }

    if (parsedUrl.pathname.startsWith('/rest/v1/')) {
      const table = parsedUrl.pathname.replace('/rest/v1/', '');
      const store = tables[table] || (tables[table] = []);

      if (method === 'GET') {
        return new Response(JSON.stringify(applyQuery(table, parsedUrl.searchParams)), { status: 200 });
      }
      if (method === 'POST') {
        const items = Array.isArray(body) ? body : [body];
        const inserted: Array<Record<string, any>> = [];
        for (const row of items) {
          const cloned = { ...row };
          store.push(cloned);
          inserted.push(cloned);
        }
        return new Response(JSON.stringify(inserted), { status: 201 });
      }
      if (method === 'PATCH') {
        const matched = applyQuery(table, parsedUrl.searchParams);
        for (const row of matched) {
          Object.assign(row, body);
        }
        return new Response(JSON.stringify(matched), { status: 200 });
      }
      if (method === 'DELETE') {
        const matched = new Set(applyQuery(table, parsedUrl.searchParams));
        const deleted = store.filter((r) => matched.has(r));
        tables[table] = store.filter((r) => !matched.has(r));
        return new Response(JSON.stringify(deleted), { status: 200 });
      }
    }

    return new Response(JSON.stringify({ error: 'Unexpected URL' }), { status: 404 });
  }) as typeof fetch;

  return { handler, tables };
}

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

describe('Fail-closed Supabase configuration (zero hardcoded fallbacks)', () => {
  it('fails closed when Supabase env vars are absent and leaves SQLite/legacy refs out of serverDb', async () => {
    const prevEnv = {
      SUPABASE_URL: process.env.SUPABASE_URL,
      VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
      SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
      VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY,
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    };

    try {
      delete process.env.SUPABASE_URL;
      delete process.env.VITE_SUPABASE_URL;
      delete process.env.SUPABASE_ANON_KEY;
      delete process.env.VITE_SUPABASE_ANON_KEY;
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;

      const cfg = getSupabaseConfig();
      assert.equal(cfg.url, '');
      assert.equal(cfg.anonKey, '');
      assert.equal(cfg.serviceRoleKey, '');
      assert.equal(isSupabaseConfigured, false);

      await assert.rejects(
        () => getOrCreateWalletPg('00000000-0000-0000-0000-000000000000'),
        (err: any) => err?.status === 503
      );

      const serverDbSrc = fs.readFileSync(path.join(process.cwd(), 'serverDb.ts'), 'utf8');
      assert.equal(serverDbSrc.includes('node:sqlite'), false);
      assert.equal(serverDbSrc.includes('avmbwggilwebofyroqol'), false);
      assert.equal(serverDbSrc.includes('ephemeralSecrets'), false);
    } finally {
      for (const [k, v] of Object.entries(prevEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it('fails closed when persistent encryption or signing secrets are missing', () => {
    const prevEnc = process.env.OLHO_DATA_ENCRYPTION_KEY;
    const prevEval = process.env.EVAL_REPORT_SIGNING_SECRET;
    try {
      delete process.env.OLHO_DATA_ENCRYPTION_KEY;
      delete process.env.EVAL_REPORT_SIGNING_SECRET;

      assert.throws(
        () => requirePersistentSecret('OLHO_DATA_ENCRYPTION_KEY'),
        (err: any) => err?.status === 503
      );
      assert.throws(
        () => encryptAtRest('https://hooks.example.com/secret'),
        (err: any) => err?.status === 503
      );
      assert.throws(
        () => requirePersistentSecret('EVAL_REPORT_SIGNING_SECRET'),
        (err: any) => err?.status === 503
      );
    } finally {
      if (prevEnc === undefined) delete process.env.OLHO_DATA_ENCRYPTION_KEY;
      else process.env.OLHO_DATA_ENCRYPTION_KEY = prevEnc;
      if (prevEval === undefined) delete process.env.EVAL_REPORT_SIGNING_SECRET;
      else process.env.EVAL_REPORT_SIGNING_SECRET = prevEval;
    }
  });
});

describe('Postgres token ledger, encrypted secrets, OTP contract signing, and activity', () => {
  it('uses atomic Postgres wallet RPCs for grants, spends, and idempotent top-ups', async () => {
    const prevUrl = process.env.SUPABASE_URL;
    const prevServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const origFetch = globalThis.fetch;

    try {
      process.env.SUPABASE_URL = 'https://mock-project.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
      const mock = createInMemoryPostgrestMock();
      globalThis.fetch = mock.handler;

      const uid = `pg-user-${crypto.randomBytes(6).toString('hex')}`;
      const initial = await getOrCreateWalletPg(uid, `${uid}@example.com`);
      assert.equal(initial.availableTokens, 1000);

      const spend = await consumeTokensPg({
        userId: uid,
        email: `${uid}@example.com`,
        cost: 15,
        externalRef: `usage:${crypto.randomUUID()}`,
        description: 'Unit test translation',
      });
      assert.equal(spend.ok, true);
      if (spend.ok) {
        assert.equal(spend.tokensCharged, 15);
        assert.equal(spend.wallet.availableTokens, 985);
      }

      const overdraft = await consumeTokensPg({
        userId: uid,
        email: `${uid}@example.com`,
        cost: 5000,
        externalRef: `usage:${crypto.randomUUID()}`,
        description: 'Should fail',
      });
      assert.equal(overdraft.ok, false);

      const extRef = `stripe:cs_test_${crypto.randomBytes(6).toString('hex')}`;
      const topup1 = await creditPurchasedTokensPg({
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

      const topup2 = await creditPurchasedTokensPg({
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
    } finally {
      globalThis.fetch = origFetch;
      if (prevUrl === undefined) delete process.env.SUPABASE_URL;
      else process.env.SUPABASE_URL = prevUrl;
      if (prevServiceRole === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = prevServiceRole;
    }
  });

  it('encrypts webhook signing secrets at rest before persisting to Postgres', async () => {
    const prevUrl = process.env.SUPABASE_URL;
    const prevServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const prevEncKey = process.env.OLHO_DATA_ENCRYPTION_KEY;
    const origFetch = globalThis.fetch;

    try {
      process.env.SUPABASE_URL = 'https://mock-project.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
      process.env.OLHO_DATA_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
      const mock = createInMemoryPostgrestMock();
      globalThis.fetch = mock.handler;

      const uid = `test-hook-owner-${crypto.randomBytes(4).toString('hex')}`;
      const created = await createIntegrationWebhook(uid, {
        name: 'Audit Hook',
        url: 'https://hooks.example.com/olho',
        events: ['translation.completed'],
      });

      const rawRow = mock.tables.integration_webhooks.find((r) => r.id === created.webhook.id);
      assert.ok(rawRow?.signing_secret);
      assert.ok(String(rawRow.signing_secret).startsWith('enc:v1:'));
      assert.notEqual(rawRow.signing_secret, created.signingSecret);

      const decrypted = await getRawWebhookForTest(uid, created.webhook.id);
      assert.equal(decrypted?.signingSecret, created.signingSecret);
      assert.equal(await deleteIntegrationWebhook(uid, created.webhook.id), true);
    } finally {
      globalThis.fetch = origFetch;
      if (prevUrl === undefined) delete process.env.SUPABASE_URL;
      else process.env.SUPABASE_URL = prevUrl;
      if (prevServiceRole === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = prevServiceRole;
      if (prevEncKey === undefined) delete process.env.OLHO_DATA_ENCRYPTION_KEY;
      else process.env.OLHO_DATA_ENCRYPTION_KEY = prevEncKey;
    }
  });

  it('requires email OTP verification before signing contracts, enforces atomic signing, records IP, and rejects replay', async () => {
    const prevUrl = process.env.SUPABASE_URL;
    const prevServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const prevEvalSecret = process.env.EVAL_REPORT_SIGNING_SECRET;
    const origFetch = globalThis.fetch;

    try {
      process.env.SUPABASE_URL = 'https://mock-project.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
      process.env.EVAL_REPORT_SIGNING_SECRET = 'unit-test-signing-secret-0123456789abcdef';
      const mock = createInMemoryPostgrestMock();
      globalThis.fetch = mock.handler;

      const uid = `test-contract-owner-${crypto.randomBytes(4).toString('hex')}`;
      const contract = await createContractRecord({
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
      assert.ok(contract.shareToken);

      const missingOtp = await signPublicContract({
        token: contract.shareToken!,
        signerName: 'Jane Doe',
        signerEmail: 'legal@partner.ke',
        signatureData: 'typed:Jane Doe',
        ipAddress: '203.0.113.42',
      });
      assert.equal(missingOtp.ok, false);
      if (!missingOtp.ok) assert.equal(missingOtp.status, 400);

      const otpIssue = await createContractSigningOtp({
        token: contract.shareToken!,
        signerEmail: 'legal@partner.ke',
        ipAddress: '203.0.113.42',
        userAgent: 'OlhoTest/1.0',
      });
      assert.equal(otpIssue.ok, true);
      if (!otpIssue.ok) return;

      const wrongOtp = await signPublicContract({
        token: contract.shareToken!,
        signerName: 'Jane Doe',
        signerEmail: 'legal@partner.ke',
        otpCode: otpIssue.otpCode === '000000' ? '999999' : '000000',
        signatureData: 'typed:Jane Doe',
        ipAddress: '203.0.113.42',
      });
      assert.equal(wrongOtp.ok, false);
      if (!wrongOtp.ok) assert.equal(wrongOtp.status, 401);

      const freshOtp = await createContractSigningOtp({
        token: contract.shareToken!,
        signerEmail: 'legal@partner.ke',
        ipAddress: '203.0.113.42',
        userAgent: 'OlhoTest/1.0',
      });
      assert.equal(freshOtp.ok, true);
      if (!freshOtp.ok) return;

      const unsafeSig = await signPublicContract({
        token: contract.shareToken!,
        signerName: 'Jane Doe',
        signerEmail: 'legal@partner.ke',
        otpCode: freshOtp.otpCode,
        signatureData: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
        ipAddress: '203.0.113.42',
      });
      assert.equal(unsafeSig.ok, false);
      if (!unsafeSig.ok) assert.equal(unsafeSig.status, 400);

      const [attemptA, attemptB] = await Promise.all([
        signPublicContract({
          token: contract.shareToken!,
          signerName: 'Jane Doe',
          signerTitle: 'General Counsel',
          signerEmail: 'legal@partner.ke',
          otpCode: freshOtp.otpCode,
          signatureData: 'typed:Jane Doe',
          ipAddress: '203.0.113.42',
          userAgent: 'OlhoTest/1.0',
        }),
        signPublicContract({
          token: contract.shareToken!,
          signerName: 'Jane Doe Duplicate',
          signerTitle: 'General Counsel',
          signerEmail: 'legal@partner.ke',
          otpCode: freshOtp.otpCode,
          signatureData: 'typed:Jane Doe Duplicate',
          ipAddress: '203.0.113.43',
          userAgent: 'OlhoTest/1.0',
        }),
      ]);

      const successes = [attemptA, attemptB].filter((r) => r.ok);
      const failures = [attemptA, attemptB].filter((r) => !r.ok);
      assert.equal(successes.length, 1);
      assert.equal(failures.length, 1);
      const validSig = successes[0];
      if (validSig.ok) {
        assert.equal(validSig.contract.status, 'signed');
        assert.equal(validSig.contract.signerVerified, true);
        assert.equal(validSig.contract.signerVerificationMethod, 'email_otp');
        assert.ok(validSig.contract.signerVerifiedAt);
      }
      const failedAttempt = failures[0];
      if (failedAttempt && failedAttempt.ok === false) {
        assert.equal(failedAttempt.status, 409);
      }

      const secondSig = await signPublicContract({
        token: contract.shareToken!,
        signerName: 'Someone Else',
        signerEmail: 'legal@partner.ke',
        otpCode: freshOtp.otpCode,
        signatureData: 'typed:Someone Else',
        ipAddress: '203.0.113.42',
      });
      assert.equal(secondSig.ok, false);
      if (!secondSig.ok) assert.equal(secondSig.status, 409);

      assert.equal(await deleteContractRecord(uid, contract.id), true);
    } finally {
      globalThis.fetch = origFetch;
      if (prevUrl === undefined) delete process.env.SUPABASE_URL;
      else process.env.SUPABASE_URL = prevUrl;
      if (prevServiceRole === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = prevServiceRole;
      if (prevEvalSecret === undefined) delete process.env.EVAL_REPORT_SIGNING_SECRET;
      else process.env.EVAL_REPORT_SIGNING_SECRET = prevEvalSecret;
    }
  });

  it('enforces shared Postgres rate-limit windows and verifies Proof-of-Work challenges', async () => {
    const prevUrl = process.env.SUPABASE_URL;
    const prevServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const origFetch = globalThis.fetch;

    try {
      process.env.SUPABASE_URL = 'https://mock-project.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
      const mock = createInMemoryPostgrestMock();
      globalThis.fetch = mock.handler;

      const r1 = await checkSharedRateLimit('unit-rl', '198.51.100.77', 3, 60_000);
      const r2 = await checkSharedRateLimit('unit-rl', '198.51.100.77', 3, 60_000);
      const r3 = await checkSharedRateLimit('unit-rl', '198.51.100.77', 3, 60_000);
      const r4 = await checkSharedRateLimit('unit-rl', '198.51.100.77', 3, 60_000);
      assert.equal(r1.allowed, true);
      assert.equal(r1.remaining, 2);
      assert.equal(r2.allowed, true);
      assert.equal(r3.allowed, true);
      assert.equal(r3.remaining, 0);
      assert.equal(r4.allowed, false);
      assert.ok(r4.retryAfterSeconds >= 1);

      const expectedAbc = crypto.createHash('sha256').update('abc').digest('hex');
      const actualAbc = Buffer.from(sha256Bytes('abc')).toString('hex');
      assert.equal(actualAbc, expectedAbc);

      const nonce = crypto.randomBytes(16).toString('hex');
      const solution = solvePowChallenge(nonce, 12);
      assert.equal(verifyPowSolution(nonce, solution, 12), true);
      assert.equal(verifyPowSolution(nonce, 'bad-solution', 20), false);
    } finally {
      globalThis.fetch = origFetch;
      if (prevUrl === undefined) delete process.env.SUPABASE_URL;
      else process.env.SUPABASE_URL = prevUrl;
      if (prevServiceRole === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = prevServiceRole;
    }
  });

  it('persists contact inquiries in Postgres and surfaces real entries in platform activity', async () => {
    const prevUrl = process.env.SUPABASE_URL;
    const prevServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const origFetch = globalThis.fetch;

    try {
      process.env.SUPABASE_URL = 'https://mock-project.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
      const mock = createInMemoryPostgrestMock();
      globalThis.fetch = mock.handler;

      const inq = await createContactInquiry({
        name: 'Test Lead',
        company: 'Kigali Labs',
        email: 'lead@kigalilabs.example',
        message: 'Enterprise localization rollout inquiry.',
      });

      const events = await listRecentPlatformActivity(20);
      assert.ok(events.some((e) => e.id === `inq-${inq.id}`));
    } finally {
      globalThis.fetch = origFetch;
      if (prevUrl === undefined) delete process.env.SUPABASE_URL;
      else process.env.SUPABASE_URL = prevUrl;
      if (prevServiceRole === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = prevServiceRole;
    }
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

describe('Authgear Admin API JWT signing & config', () => {
  it('fails closed when AUTHGEAR_KEY_ID or AUTHGEAR_PRIVATE_KEY are missing and signs valid RS256 JWTs when configured', () => {
    const prevEndpoint = process.env.AUTHGEAR_ADMIN_ENDPOINT;
    const prevProjectId = process.env.AUTHGEAR_PROJECT_ID;
    const prevKeyId = process.env.AUTHGEAR_KEY_ID;
    const prevPrivateKey = process.env.AUTHGEAR_PRIVATE_KEY;

    try {
      delete process.env.AUTHGEAR_KEY_ID;
      delete process.env.AUTHGEAR_PRIVATE_KEY;
      const missingCfg = getAuthgearConfig();
      assert.equal(missingCfg.configured, false);
      assert.equal(missingCfg.endpoint, 'https://olho-ai.authgear.cloud/_api/admin/graphql');
      assert.equal(missingCfg.projectId, 'olho-ai');
      assert.ok(missingCfg.missing.includes('AUTHGEAR_KEY_ID'));
      assert.ok(missingCfg.missing.includes('AUTHGEAR_PRIVATE_KEY'));

      const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
        modulusLength: 2048,
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      });

      process.env.AUTHGEAR_KEY_ID = 'test-authgear-kid';
      process.env.AUTHGEAR_PRIVATE_KEY = privateKey.replace(/\n/g, '\\n');

      const readyCfg = getAuthgearConfig();
      assert.equal(readyCfg.configured, true);
      const token = createAuthgearAdminJwt(readyCfg, 1_700_000_000);
      const [hB64, pB64, sB64] = token.split('.');
      assert.ok(hB64 && pB64 && sB64);

      const header = JSON.parse(Buffer.from(hB64, 'base64url').toString('utf8'));
      const payload = JSON.parse(Buffer.from(pB64, 'base64url').toString('utf8'));
      assert.equal(header.alg, 'RS256');
      assert.equal(header.kid, 'test-authgear-kid');
      assert.equal(payload.aud, 'olho-ai');
      assert.equal(payload.iat, 1_699_999_970);
      assert.equal(payload.exp, 1_700_000_300);

      const verifier = crypto.createVerify('RSA-SHA256');
      verifier.update(`${hB64}.${pB64}`);
      verifier.end();
      assert.equal(verifier.verify(publicKey, Buffer.from(sB64, 'base64url')), true);
    } finally {
      if (prevEndpoint === undefined) delete process.env.AUTHGEAR_ADMIN_ENDPOINT;
      else process.env.AUTHGEAR_ADMIN_ENDPOINT = prevEndpoint;
      if (prevProjectId === undefined) delete process.env.AUTHGEAR_PROJECT_ID;
      else process.env.AUTHGEAR_PROJECT_ID = prevProjectId;
      if (prevKeyId === undefined) delete process.env.AUTHGEAR_KEY_ID;
      else process.env.AUTHGEAR_KEY_ID = prevKeyId;
      if (prevPrivateKey === undefined) delete process.env.AUTHGEAR_PRIVATE_KEY;
      else process.env.AUTHGEAR_PRIVATE_KEY = prevPrivateKey;
    }
  });
});
