import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import mammoth from 'mammoth';
import { extractText as extractPdfText } from 'unpdf';

const CLIENT_HEADERS = { 'User-Agent': 'aistudio-build' };

export type AiProviderId = 'gemini' | 'deepseek' | 'kimi' | 'openai' | 'openrouter';

export interface AiAttachment {
  mimeType: string;
  data: string;
  name?: string;
}

export interface GenerateTextOptions {
  prompt: string;
  systemInstruction?: string;
  geminiModel?: string;
  responseSchema?: any;
  expectJson?: boolean;
  attachments?: AiAttachment[];
  temperature?: number;
}

export interface GenerateTextResult {
  text: string;
  provider: AiProviderId;
  model: string;
  usage: {
    promptTokens: number;
    outputTokens: number;
  };
}

function readFirstEnv(names: string[], fallbackPattern?: RegExp): string {
  for (const name of names) {
    const val = (process.env[name] || '').trim();
    if (val && !/^PLACEHOLDER/i.test(val)) {
      return val;
    }
  }
  if (fallbackPattern) {
    for (const [envName, rawVal] of Object.entries(process.env)) {
      if (/_(URL|BASE|MODEL|ENV|ORG|ID)$/i.test(envName)) continue;
      if (!fallbackPattern.test(envName)) continue;
      const val = (rawVal || '').trim();
      if (val && !/^PLACEHOLDER/i.test(val)) {
        return val;
      }
    }
  }
  return '';
}

function getProviderApiKey(provider: AiProviderId): string {
  switch (provider) {
    case 'gemini':
      return readFirstEnv(['GEMINI_API_KEY']);
    case 'kimi':
      return readFirstEnv(
        ['KIMI_API_KEY', 'MOONSHOT_API_KEY', 'KIMI_KEY', 'MOONSHOT_KEY', 'KIMI_AI_API_KEY', 'KIMI_AI_KEY'],
        /^(?:KIMI|MOONSHOT).*KEY$|^KIMI|^MOONSHOT/i
      );
    case 'openai':
      return readFirstEnv(
        ['OPENAI_API_KEY', 'OPEN_AI_API_KEY', 'OPENAI_KEY', 'OPEN_AI_KEY'],
        /^OPEN_?AI.*KEY$|^OPEN_?AI$/i
      );
    case 'deepseek':
      return readFirstEnv(
        ['DEEPSEEK_API_KEY', 'DEEP_SEEK_API_KEY', 'DEEPSEEK_KEY', 'DEEP_SEEK_KEY'],
        /^DEEP_?SEEK.*KEY$|^DEEP_?SEEK$/i
      );
    case 'openrouter':
      return readFirstEnv(
        [
          'OPENROUTER_API_KEY',
          'OPEN_ROUTER_API_KEY',
          'OPENROUTER_KEY',
          'OPEN_ROUTER_KEY',
          'OPENROUTE_API_KEY',
          'OPEN_ROUTE_API_KEY',
          'OPENROUTE_KEY',
          'OPEN_ROUTE_KEY',
        ],
        /^OPEN_?ROUTE?R?.*KEY$|^OPEN_?ROUTER$/i
      );
  }
}

function hashKey(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 12);
}

// Cooldown cache keyed by provider+keyHash so a known-403/401 key doesn't add extra latency on every call,
// while immediately resetting if the user updates the secret or after cooldown expires.
const providerCooldowns = new Map<string, { until: number; reason: string }>();

function sanitizeProviderMessage(message: string): string {
  return String(message || '')
    .replace(/<ak-[^>]+>/gi, '[redacted-key]')
    .replace(/\borg-[a-z0-9_-]{8,}\b/gi, '[redacted-org]')
    .replace(/\bsk-[a-zA-Z0-9_-]{12,}\b/g, '[redacted-key]')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function isProviderInCooldown(provider: AiProviderId, key: string): boolean {
  const cacheKey = `${provider}:${hashKey(key)}`;
  const entry = providerCooldowns.get(cacheKey);
  if (!entry) return false;
  if (Date.now() >= entry.until) {
    providerCooldowns.delete(cacheKey);
    return false;
  }
  return true;
}

function markProviderCooldown(provider: AiProviderId, key: string, status: number, reason: string) {
  if (!key) return;
  const isAuthFailure =
    status === 401 ||
    status === 403 ||
    (status === 400 && /API_KEY_INVALID|API key not valid|invalid.*api.*key/i.test(reason));
  const isBillingOrQuotaExhausted =
    status === 402 ||
    (status === 429 && /insufficient|no credits|balance|suspended|billing|payment|quota/i.test(reason)) ||
    /insufficient balance|no credits remaining|account.*suspended/i.test(reason);

  if (isAuthFailure || isBillingOrQuotaExhausted) {
    const cacheKey = `${provider}:${hashKey(key)}`;
    providerCooldowns.set(cacheKey, {
      until: Date.now() + 5 * 60 * 1000,
      reason: sanitizeProviderMessage(reason),
    });
  }
}

export function isGeminiDirectAvailable(): boolean {
  const key = getProviderApiKey('gemini');
  return Boolean(key && !isProviderInCooldown('gemini', key));
}

export function markGeminiDirectFailure(err: unknown): void {
  const key = getProviderApiKey('gemini');
  if (!key) return;
  const info = getErrorInfo(err);
  markProviderCooldown('gemini', key, info.status, info.message);
}

function createGeminiClient(apiVersion?: 'v1beta') {
  const apiKey = getProviderApiKey('gemini');
  return new GoogleGenAI({
    apiKey: apiKey || undefined,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: { headers: CLIENT_HEADERS },
  });
}

// Keep exported client factories in case specialized Live/File APIs need direct access
export function getGeminiClients() {
  return {
    ai: createGeminiClient(),
    liveAi: createGeminiClient('v1beta'),
    ttsAi: createGeminiClient('v1beta'),
  };
}

export function getAiProvidersStatus() {
  return {
    gemini: Boolean(getProviderApiKey('gemini')),
    deepseek: Boolean(getProviderApiKey('deepseek')),
    kimi: Boolean(getProviderApiKey('kimi')),
    openai: Boolean(getProviderApiKey('openai')),
    openrouter: Boolean(getProviderApiKey('openrouter')),
  };
}

export function hasAnyAiProviderConfigured(): boolean {
  const s = getAiProvidersStatus();
  return s.gemini || s.deepseek || s.kimi || s.openai || s.openrouter;
}

export function getErrorInfo(err: unknown): { status: number; message: string } {
  if (err && typeof err === 'object') {
    const anyErr = err as Record<string, any>;
    const rawStatus = anyErr.status || anyErr.statusCode || anyErr.code;
    const status = typeof rawStatus === 'number' && rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
    let message =
      typeof anyErr.message === 'string' && anyErr.message.trim()
        ? anyErr.message.trim()
        : 'An unexpected AI service error occurred.';
    if (message.startsWith('{')) {
      try {
        const parsed = JSON.parse(message);
        if (parsed?.error?.message) message = String(parsed.error.message);
      } catch {
        // keep original string
      }
    }
    if (status === 403 || /PERMISSION_DENIED|Permission denied/i.test(message)) {
      return {
        status: 403,
        message: message.includes('Settings > Secrets')
          ? message
          : 'AI provider permission denied (403). Please verify your API keys in Settings > Secrets.',
      };
    }
    if (status === 400 && /API_KEY_INVALID|API key not valid/i.test(message)) {
      return {
        status: 400,
        message: 'Invalid AI API key. Please verify your API keys in Settings > Secrets.',
      };
    }
    return { status, message: sanitizeProviderMessage(message) };
  }
  return { status: 500, message: 'An unexpected AI service error occurred.' };
}

function geminiTypeToJsonType(t: any): string {
  switch (t) {
    case Type.OBJECT:
    case 'OBJECT':
      return 'object';
    case Type.ARRAY:
    case 'ARRAY':
      return 'array';
    case Type.STRING:
    case 'STRING':
      return 'string';
    case Type.NUMBER:
    case 'NUMBER':
      return 'number';
    case Type.INTEGER:
    case 'INTEGER':
      return 'integer';
    case Type.BOOLEAN:
    case 'BOOLEAN':
      return 'boolean';
    case Type.NULL:
    case 'NULL':
      return 'null';
    default:
      return typeof t === 'string' ? t.toLowerCase() : 'string';
  }
}

export function geminiSchemaToJsonSchema(schema: any): any {
  if (!schema || typeof schema !== 'object') return schema;
  const out: Record<string, any> = {};
  if (schema.type !== undefined) {
    out.type = geminiTypeToJsonType(schema.type);
  }
  if (schema.description) out.description = schema.description;
  if (Array.isArray(schema.enum)) out.enum = schema.enum;
  if (Array.isArray(schema.required)) out.required = schema.required;
  if (schema.properties && typeof schema.properties === 'object') {
    out.properties = {};
    for (const [k, v] of Object.entries(schema.properties)) {
      out.properties[k] = geminiSchemaToJsonSchema(v);
    }
  }
  if (schema.items) {
    out.items = geminiSchemaToJsonSchema(schema.items);
  }
  return out;
}

export function extractJsonFromAiText(rawText: string, expectArray = false): string {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return expectArray ? '[]' : '{}';

  const tryParse = (candidate: string): { ok: true; value: any } | { ok: false } => {
    try {
      return { ok: true, value: JSON.parse(candidate) };
    } catch {
      return { ok: false };
    }
  };

  const candidates: string[] = [trimmed];
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    candidates.push(fenced[1].trim());
  }

  const startChar = expectArray ? '[' : '{';
  const endChar = expectArray ? ']' : '}';
  const firstIdx = trimmed.indexOf(startChar);
  const lastIdx = trimmed.lastIndexOf(endChar);
  if (firstIdx >= 0 && lastIdx > firstIdx) {
    candidates.push(trimmed.slice(firstIdx, lastIdx + 1));
  }
  // Also allow object wrapper if expectArray
  if (expectArray) {
    const objStart = trimmed.indexOf('{');
    const objEnd = trimmed.lastIndexOf('}');
    if (objStart >= 0 && objEnd > objStart) {
      candidates.push(trimmed.slice(objStart, objEnd + 1));
    }
  }

  for (const cand of candidates) {
    const parsed = tryParse(cand);
    if (parsed.ok) {
      if (expectArray && !Array.isArray(parsed.value) && parsed.value && typeof parsed.value === 'object') {
        const arrVal =
          parsed.value.items ||
          parsed.value.results ||
          parsed.value.data ||
          Object.values(parsed.value).find((v) => Array.isArray(v));
        if (Array.isArray(arrVal)) {
          return JSON.stringify(arrVal);
        }
      }
      return JSON.stringify(parsed.value);
    }
  }

  throw new Error(`AI provider returned non-JSON output where JSON was required.`);
}

function stripRtfText(rtf: string): string {
  return rtf
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\tab/g, '\t')
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\u(-?\d+)\??/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCharCode(n < 0 ? n + 65536 : n) : '';
    })
    .replace(/\{\\\*[^{}]*\}/g, ' ')
    .replace(/\\[a-zA-Z]+-?\d*\s?/g, '')
    .replace(/[{}]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractLegacyDocText(buf: Buffer): string {
  // Check if file is actually a ZIP-based .docx saved with .doc extension
  if (buf.length >= 2 && buf[0] === 0x50 && buf[1] === 0x4b) {
    return '';
  }
  const latin = buf.toString('latin1');
  if (latin.trimStart().startsWith('{\\rtf')) {
    return stripRtfText(latin);
  }
  // Extract printable UTF-16LE runs and ASCII text segments from OLE2 Word binary
  const utf16Runs = buf.toString('utf16le').match(/[\x20-\x7E\u00A0-\u024F\r\n\t]{16,}/g) || [];
  const asciiRuns = latin.match(/[\x20-\x7E\r\n\t]{20,}/g) || [];
  const noiseRegex = /^(Microsoft Word|MSWordDoc|Word\.Document|Root Entry|SummaryInformation|DocumentSummaryInformation|1Table|0Table|CompObj|Macros|Normal\.dotm|Times New Roman|Calibri|Arial|Cambria|Helvetica)/i;
  const segments = [...utf16Runs, ...asciiRuns]
    .map((s) => s.replace(/\r\n?/g, '\n').trim())
    .filter((s) => s.length >= 16 && /[a-zA-Z]{3,}/.test(s) && !noiseRegex.test(s));
  const unique = Array.from(new Set(segments));
  return unique.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export async function extractDocumentText(att: AiAttachment): Promise<{ text: string; format: string }> {
  const buf = Buffer.from(att.data, 'base64');
  const lowerName = (att.name || '').toLowerCase();
  const mime = (att.mimeType || '').toLowerCase();

  if (
    mime.includes('wordprocessingml') ||
    lowerName.endsWith('.docx') ||
    (lowerName.endsWith('.doc') && buf.length >= 2 && buf[0] === 0x50 && buf[1] === 0x4b)
  ) {
    const res = await mammoth.extractRawText({ buffer: buf });
    const text = String(res?.value || '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return { text, format: 'docx' };
  }

  if (mime === 'application/msword' || lowerName.endsWith('.doc')) {
    const text = extractLegacyDocText(buf);
    return { text, format: 'doc' };
  }

  if (mime === 'application/pdf' || lowerName.endsWith('.pdf')) {
    try {
      const pdfRes = await extractPdfText(new Uint8Array(buf), { mergePages: true });
      const extracted = String(pdfRes?.text || '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      if (extracted) {
        return { text: extracted, format: 'pdf' };
      }
    } catch {
      // fall through to stream fallback below
    }
    const raw = buf.toString('latin1');
    const textChunks: string[] = [];
    const parenRegex = /\(([^()\\]{3,200})\)/g;
    let match: RegExpExecArray | null;
    while ((match = parenRegex.exec(raw)) !== null && textChunks.length < 600) {
      const cleaned = match[1].replace(/[^\x20-\x7E\u00A0-\u024F]/g, ' ').trim();
      if (cleaned.length >= 3 && /[a-zA-Z]{2,}/.test(cleaned)) {
        textChunks.push(cleaned);
      }
    }
    const combined = textChunks.join(' ').replace(/\s+/g, ' ').trim();
    return { text: combined, format: 'pdf' };
  }

  if (
    mime.startsWith('text/') ||
    /json|xml|csv|markdown|yaml/i.test(mime) ||
    /\.(txt|csv|json|md|markdown)$/i.test(lowerName)
  ) {
    return { text: buf.toString('utf8').replace(/\r\n/g, '\n').trim(), format: 'text' };
  }

  return { text: '', format: 'binary' };
}

async function extractReadableAttachmentText(att: AiAttachment): Promise<string> {
  try {
    const { text } = await extractDocumentText(att);
    return text.slice(0, 35000);
  } catch {
    return '';
  }
}

async function callOpenAiCompatibleChat(params: {
  provider: 'deepseek' | 'kimi' | 'openai' | 'openrouter';
  apiKey: string;
  baseUrls: string[];
  models: string[];
  extraHeaders?: Record<string, string>;
  options: GenerateTextOptions;
}): Promise<GenerateTextResult> {
  const { provider, apiKey, baseUrls, models, extraHeaders, options } = params;
  const jsonSchema = options.responseSchema ? geminiSchemaToJsonSchema(options.responseSchema) : null;
  const expectArray = jsonSchema?.type === 'array';
  const expectJson = Boolean(options.expectJson || jsonSchema);

  let systemContent = (options.systemInstruction || '').trim();
  if (expectJson) {
    const schemaNote = jsonSchema
      ? `Return strictly valid ${expectArray ? 'JSON array' : 'JSON object'} matching this JSON Schema (no markdown code fences, no extra text):\n${JSON.stringify(jsonSchema)}`
      : `Return strictly valid JSON (no markdown code fences, no explanatory prose).`;
    systemContent = systemContent ? `${systemContent}\n\n${schemaNote}` : schemaNote;
  }

  let textPrompt = options.prompt;
  const imageParts: Array<{ type: 'image_url'; image_url: { url: string } }> = [];
  for (const att of options.attachments || []) {
    if (!att?.data || !att?.mimeType) continue;
    if (att.mimeType.startsWith('image/')) {
      imageParts.push({
        type: 'image_url',
        image_url: { url: `data:${att.mimeType};base64,${att.data}` },
      });
    } else {
      const extracted = await extractReadableAttachmentText(att);
      if (extracted) {
        textPrompt += `\n\n[Attached File: ${att.name || att.mimeType}]\n${extracted}`;
      } else {
        textPrompt += `\n\n[Attached Binary File: ${att.name || att.mimeType} (${Math.round((att.data.length * 3) / 4 / 1024)} KB)]`;
      }
    }
  }

  const userContent: any =
    imageParts.length > 0
      ? [{ type: 'text', text: textPrompt }, ...imageParts]
      : textPrompt;

  const messages: any[] = [];
  if (systemContent) {
    messages.push({ role: 'system', content: systemContent });
  }
  messages.push({ role: 'user', content: userContent });

  let lastError: any = null;

  for (const baseUrl of baseUrls) {
    const cleanBase = baseUrl.replace(/\/+$/, '');
    for (const model of models) {
      if (!model) continue;
      const attemptVariants = expectJson && !expectArray ? [true, false] : [false];

      for (const useJsonMode of attemptVariants) {
        try {
          const body: Record<string, any> = {
            model,
            messages,
            ...(typeof options.temperature === 'number' ? { temperature: options.temperature } : {}),
            ...(useJsonMode ? { response_format: { type: 'json_object' } } : {}),
          };

          const resp = await fetch(`${cleanBase}/chat/completions`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
              ...(extraHeaders || {}),
            },
            body: JSON.stringify(body),
          });

          const rawText = await resp.text();
          let data: any = {};
          try {
            data = JSON.parse(rawText);
          } catch {
            data = { error: { message: rawText.slice(0, 300) } };
          }

          if (!resp.ok) {
            const errMsg = data?.error?.message || data?.message || `${provider} HTTP ${resp.status}`;
            const errObj = Object.assign(new Error(`${provider} (${model}): ${errMsg}`), { status: resp.status });
            lastError = errObj;

            // Auth errors should immediately abort further model retries for this baseUrl
            if (resp.status === 401 || resp.status === 403 || resp.status === 402 || resp.status === 429) {
              break;
            }
            // If response_format rejected, retry without response_format
            if (resp.status === 400 && useJsonMode && /response_format|json_object/i.test(errMsg)) {
              continue;
            }
            // Otherwise try next model
            break;
          }

          const rawContent = data?.choices?.[0]?.message?.content;
          const contentText = Array.isArray(rawContent)
            ? rawContent.map((c: any) => c?.text || '').join('')
            : String(rawContent || '');

          if (!contentText.trim()) {
            lastError = Object.assign(new Error(`${provider} (${model}) returned an empty completion.`), { status: 502 });
            break;
          }

          const finalText = expectJson ? extractJsonFromAiText(contentText, expectArray) : contentText.trim();
          const usage = data?.usage || {};
          return {
            text: finalText,
            provider,
            model,
            usage: {
              promptTokens: Number(usage.prompt_tokens || Math.max(20, Math.ceil(textPrompt.length / 4))),
              outputTokens: Number(usage.completion_tokens || Math.max(20, Math.ceil(finalText.length / 4))),
            },
          };
        } catch (err: any) {
          lastError = err;
          if (!useJsonMode) break;
        }
      }

      const lastStatus = Number(lastError?.status || 500);
      if (lastStatus === 402 || lastStatus === 429) {
        markProviderCooldown(provider, apiKey, lastStatus, String(lastError?.message || ''));
        throw lastError;
      }
      if (lastStatus === 401 || lastStatus === 403) {
        // For Kimi, allow trying second regional baseUrl (moonshot.ai vs moonshot.cn) before failing over
        break;
      }
    }
  }

  const finalErr = lastError || new Error(`${provider} completion failed.`);
  markProviderCooldown(provider, apiKey, Number(finalErr?.status || 500), String(finalErr?.message || ''));
  throw finalErr;
}

export async function generateWithFallback(options: GenerateTextOptions): Promise<GenerateTextResult> {
  const errors: Array<{ provider: AiProviderId; status: number; message: string }> = [];
  const expectArray = geminiSchemaToJsonSchema(options.responseSchema)?.type === 'array';
  const expectJson = Boolean(options.expectJson || options.responseSchema);

  // 1. Try Gemini first (unless missing or its exact key recently failed auth/403)
  const geminiKey = getProviderApiKey('gemini');
  if (geminiKey && !isProviderInCooldown('gemini', geminiKey)) {
    try {
      const ai = createGeminiClient();
      const parts: any[] = [];
      for (const att of options.attachments || []) {
        if (att?.data && att?.mimeType) {
          parts.push({ inlineData: { mimeType: att.mimeType, data: att.data } });
        }
      }
      parts.push({ text: options.prompt });

      const config: Record<string, any> = {};
      if (options.systemInstruction) config.systemInstruction = options.systemInstruction;
      if (options.responseSchema) {
        config.responseMimeType = 'application/json';
        config.responseSchema = options.responseSchema;
      } else if (options.expectJson) {
        config.responseMimeType = 'application/json';
      }

      const model = options.geminiModel || 'gemini-4-hydrogen';
      const resp = await ai.models.generateContent({
        model,
        contents: parts.length === 1 ? options.prompt : { parts },
        ...(Object.keys(config).length > 0 ? { config } : {}),
      });

      const rawText = (resp.text || '').trim();
      const finalText = expectJson ? extractJsonFromAiText(rawText, expectArray) : rawText;
      const usage: any = (resp as any).usageMetadata || {};
      return {
        text: finalText,
        provider: 'gemini',
        model,
        usage: {
          promptTokens: Number(usage.promptTokenCount || Math.max(20, Math.ceil(options.prompt.length / 4))),
          outputTokens: Number(usage.candidatesTokenCount || Math.max(20, Math.ceil(finalText.length / 4))),
        },
      };
    } catch (err: any) {
      const info = getErrorInfo(err);
      markProviderCooldown('gemini', geminiKey, info.status, info.message);
      errors.push({ provider: 'gemini', status: info.status, message: info.message });
    }
  }

  // 2. Fallback 1: DeepSeek (text / extracted document content; skip for raw image vision inputs)
  const hasImageAttachments = (options.attachments || []).some((att) => Boolean(att?.data && att?.mimeType?.startsWith('image/')));
  const deepseekKey = getProviderApiKey('deepseek');
  if (deepseekKey && !hasImageAttachments && !isProviderInCooldown('deepseek', deepseekKey)) {
    try {
      const baseUrl = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1').trim();
      const configuredModel = (process.env.DEEPSEEK_MODEL || '').trim();
      const models = Array.from(
        new Set([configuredModel, 'deepseek-chat', ...(!expectJson ? ['deepseek-reasoner'] : [])].filter(Boolean))
      );
      return await callOpenAiCompatibleChat({
        provider: 'deepseek',
        apiKey: deepseekKey,
        baseUrls: [baseUrl],
        models,
        options,
      });
    } catch (err: any) {
      const info = getErrorInfo(err);
      markProviderCooldown('deepseek', deepseekKey, info.status, info.message);
      errors.push({ provider: 'deepseek', status: info.status, message: info.message });
    }
  }

  // 3. Fallback 2: Kimi (Moonshot AI)
  const kimiKey = getProviderApiKey('kimi');
  if (kimiKey && !isProviderInCooldown('kimi', kimiKey)) {
    try {
      const configuredBase = (process.env.KIMI_BASE_URL || process.env.MOONSHOT_BASE_URL || '').trim();
      const baseUrls = configuredBase
        ? [configuredBase]
        : ['https://api.moonshot.ai/v1', 'https://api.moonshot.cn/v1'];
      const configuredModel = (process.env.KIMI_MODEL || '').trim();
      const models = Array.from(
        new Set([configuredModel, 'kimi-k2-turbo-preview', 'kimi-k2-0905-preview', 'kimi-k2.5', 'moonshot-v1-8k'].filter(Boolean))
      );
      return await callOpenAiCompatibleChat({
        provider: 'kimi',
        apiKey: kimiKey,
        baseUrls,
        models,
        options,
      });
    } catch (err: any) {
      const info = getErrorInfo(err);
      markProviderCooldown('kimi', kimiKey, info.status, info.message);
      errors.push({ provider: 'kimi', status: info.status, message: info.message });
    }
  }

  // 4. Fallback 3: OpenAI
  const openaiKey = getProviderApiKey('openai');
  if (openaiKey && !isProviderInCooldown('openai', openaiKey)) {
    try {
      const baseUrl = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').trim();
      const configuredModel = (process.env.OPENAI_MODEL || '').trim();
      const models = Array.from(new Set([configuredModel, 'gpt-4o-mini', 'gpt-4o'].filter(Boolean)));
      return await callOpenAiCompatibleChat({
        provider: 'openai',
        apiKey: openaiKey,
        baseUrls: [baseUrl],
        models,
        options,
      });
    } catch (err: any) {
      const info = getErrorInfo(err);
      markProviderCooldown('openai', openaiKey, info.status, info.message);
      errors.push({ provider: 'openai', status: info.status, message: info.message });
    }
  }

  // 5. Fallback 4: OpenRouter
  const openrouterKey = getProviderApiKey('openrouter');
  if (openrouterKey && !isProviderInCooldown('openrouter', openrouterKey)) {
    try {
      const baseUrl = (process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1').trim();
      const configuredModel = (process.env.OPENROUTER_MODEL || '').trim();
      const models = Array.from(
        new Set(
          [
            configuredModel,
            'openai/gpt-4o-mini',
            'google/gemini-2.5-flash',
            'moonshotai/kimi-k2',
            'meta-llama/llama-3.3-70b-instruct',
          ].filter(Boolean)
        )
      );
      return await callOpenAiCompatibleChat({
        provider: 'openrouter',
        apiKey: openrouterKey,
        baseUrls: [baseUrl],
        models,
        extraHeaders: {
          'HTTP-Referer': process.env.APP_URL || 'https://olho.ai',
          'X-Title': 'Olho AI',
        },
        options,
      });
    } catch (err: any) {
      const info = getErrorInfo(err);
      markProviderCooldown('openrouter', openrouterKey, info.status, info.message);
      errors.push({ provider: 'openrouter', status: info.status, message: info.message });
    }
  }

  if (errors.length === 0) {
    throw Object.assign(
      new Error(
        'No active AI API key is available. Add GEMINI_API_KEY, DEEPSEEK_API_KEY, KIMI_API_KEY, OPENAI_API_KEY, or OPENROUTER_API_KEY in Settings > Secrets.'
      ),
      { status: 503 }
    );
  }

  const summary = errors.map((e) => `${e.provider}: ${sanitizeProviderMessage(e.message)}`).join(' | ');
  const bestStatus = errors[errors.length - 1]?.status || 502;
  console.warn(`[AI Router] All configured AI providers failed: ${summary}`);
  throw Object.assign(new Error(`All configured AI providers failed. ${summary}`), { status: bestStatus });
}

export async function generateTtsAudioWithFallback(text: string, voiceName = 'Kore'): Promise<{ audioBase64: string; provider: AiProviderId }> {
  const errors: string[] = [];

  // 1. Gemini TTS
  const geminiKey = getProviderApiKey('gemini');
  if (geminiKey && !isProviderInCooldown('gemini', geminiKey)) {
    try {
      const ttsAi = createGeminiClient('v1beta');
      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [{ role: 'user', parts: [{ text }] }],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
        },
      });
      const audioBase64 = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || '';
      if (audioBase64) {
        return { audioBase64, provider: 'gemini' };
      }
      errors.push('gemini: Empty audio output');
    } catch (err: any) {
      const info = getErrorInfo(err);
      markProviderCooldown('gemini', geminiKey, info.status, info.message);
      errors.push(`gemini (${info.status}): ${info.message}`);
    }
  }

  // 2. OpenAI TTS (returns 24kHz 16-bit LE PCM matching Gemini's client AudioContext decoder)
  const openaiKey = getProviderApiKey('openai');
  if (openaiKey && !isProviderInCooldown('openai', openaiKey)) {
    try {
      const voiceMap: Record<string, string> = {
        Kore: 'nova',
        Zephyr: 'echo',
        Puck: 'alloy',
        Charon: 'onyx',
        Fenrir: 'fable',
      };
      const baseUrl = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
      const resp = await fetch(`${baseUrl}/audio/speech`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: 'tts-1',
          input: text,
          voice: voiceMap[voiceName] || 'nova',
          response_format: 'pcm',
        }),
      });
      if (!resp.ok) {
        const msg = await resp.text();
        const errObj = Object.assign(new Error(msg.slice(0, 200)), { status: resp.status });
        markProviderCooldown('openai', openaiKey, resp.status, msg);
        throw errObj;
      }
      const arrBuf = await resp.arrayBuffer();
      return { audioBase64: Buffer.from(arrBuf).toString('base64'), provider: 'openai' };
    } catch (err: any) {
      const info = getErrorInfo(err);
      errors.push(`openai (${info.status}): ${info.message}`);
    }
  }

  throw Object.assign(
    new Error(
      errors.length > 0
        ? `Speech synthesis failed across providers (${errors.join(' | ')}).`
        : 'Speech synthesis requires GEMINI_API_KEY or OPENAI_API_KEY in Settings > Secrets.'
    ),
    { status: 502 }
  );
}

export async function transcribeAudioWithFallback(params: {
  mimeType: string;
  data: string;
  style?: string;
}): Promise<{ text: string; provider: AiProviderId }> {
  const errors: string[] = [];
  const style = params.style || 'normal';
  const prompt = `Transcribe audio accurately. Style: ${style}. Preserve technical, medical, legal, and regional terms accurately.`;

  // 1. Gemini Audio Transcription
  const geminiKey = getProviderApiKey('gemini');
  if (geminiKey && !isProviderInCooldown('gemini', geminiKey)) {
    try {
      const ai = createGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: { parts: [{ inlineData: { mimeType: params.mimeType, data: params.data } }, { text: prompt }] },
      });
      if (response.text) {
        return { text: response.text, provider: 'gemini' };
      }
      errors.push('gemini: Empty transcription output');
    } catch (err: any) {
      const info = getErrorInfo(err);
      markProviderCooldown('gemini', geminiKey, info.status, info.message);
      errors.push(`gemini (${info.status}): ${info.message}`);
    }
  }

  // 2. OpenAI Audio Transcription (Whisper / gpt-4o-mini-transcribe)
  const openaiKey = getProviderApiKey('openai');
  if (openaiKey && !isProviderInCooldown('openai', openaiKey)) {
    const extMap: Record<string, string> = {
      'audio/mpeg': 'mp3',
      'audio/mp3': 'mp3',
      'audio/wav': 'wav',
      'audio/x-wav': 'wav',
      'audio/webm': 'webm',
      'audio/ogg': 'ogg',
      'audio/mp4': 'm4a',
      'audio/m4a': 'm4a',
      'audio/flac': 'flac',
    };
    const ext = extMap[params.mimeType.toLowerCase()] || 'webm';
    const baseUrl = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const buffer = Buffer.from(params.data, 'base64');

    for (const model of ['gpt-4o-mini-transcribe', 'whisper-1']) {
      try {
        const form = new FormData();
        form.append('file', new Blob([buffer], { type: params.mimeType }), `audio.${ext}`);
        form.append('model', model);
        form.append('prompt', prompt);

        const resp = await fetch(`${baseUrl}/audio/transcriptions`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${openaiKey}` },
          body: form,
        });
        const raw = await resp.text();
        let parsed: any = {};
        try {
          parsed = JSON.parse(raw);
        } catch {
          parsed = { error: { message: raw.slice(0, 200) } };
        }
        if (!resp.ok) {
          const msg = sanitizeProviderMessage(parsed?.error?.message || `OpenAI HTTP ${resp.status}`);
          markProviderCooldown('openai', openaiKey, resp.status, msg);
          if (resp.status === 401 || resp.status === 403 || resp.status === 402 || resp.status === 429) {
            errors.push(`openai (${resp.status}): ${msg}`);
            break;
          }
          errors.push(`openai/${model} (${resp.status}): ${msg}`);
          continue;
        }
        if (parsed?.text !== undefined) {
          return { text: String(parsed.text || ''), provider: 'openai' };
        }
      } catch (err: any) {
        errors.push(`openai/${model}: ${err?.message || 'failed'}`);
      }
    }
  }

  // 3. OpenRouter audio fallback (for wav/mp3 via audio-capable models)
  const openrouterKey = getProviderApiKey('openrouter');
  const format = params.mimeType.includes('wav') ? 'wav' : params.mimeType.includes('mp3') || params.mimeType.includes('mpeg') ? 'mp3' : '';
  if (openrouterKey && format && !isProviderInCooldown('openrouter', openrouterKey)) {
    try {
      const baseUrl = (process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/+$/, '');
      const resp = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openrouterKey}`,
          'HTTP-Referer': process.env.APP_URL || 'https://olho.ai',
          'X-Title': 'Olho AI',
        },
        body: JSON.stringify({
          model: 'google/gemini-2.5-flash',
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: `${prompt} Return ONLY the transcription text.` },
                { type: 'input_audio', input_audio: { data: params.data, format } },
              ],
            },
          ],
        }),
      });
      const data: any = await resp.json().catch(() => ({}));
      if (resp.ok && data?.choices?.[0]?.message?.content) {
        return { text: String(data.choices[0].message.content).trim(), provider: 'openrouter' };
      }
      errors.push(`openrouter (${resp.status}): ${data?.error?.message || 'transcription failed'}`);
    } catch (err: any) {
      errors.push(`openrouter: ${err?.message || 'failed'}`);
    }
  }

  throw Object.assign(
    new Error(
      errors.length > 0
        ? `Audio transcription failed across providers (${errors.join(' | ')}).`
        : 'Audio transcription requires GEMINI_API_KEY or OPENAI_API_KEY in Settings > Secrets.'
    ),
    { status: 502 }
  );
}
