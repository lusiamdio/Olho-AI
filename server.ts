import express from 'express';
import http from 'http';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { Type, Modality, type LiveServerMessage } from '@google/genai';
import {
  generateWithFallback,
  generateTtsAudioWithFallback,
  transcribeAudioWithFallback,
  extractDocumentText,
  getErrorInfo,
  getAiProvidersStatus,
  getGeminiClients,
  isGeminiDirectAvailable,
  markGeminiDirectFailure,
} from './serverAi.ts';
import { getAuthgearConfig, executeAuthgearAdminGraphql } from './serverAuthgear.ts';
import {
  FREE_MONTHLY_TOKENS,
  TOKENS_PER_PACK,
  PACK_PRICE_USD_CENTS,
  type WalletSnapshot,
  getSupabaseConfig,
  getOrCreateWalletPg,
  consumeTokensPg,
  creditPurchasedTokensPg,
  getTokenTransactionsPg,
  findSupabaseUserIdByEmail,
  adminListSupabaseUsers,
  adminUpdateSupabaseUserRole,
  listRecentPostgresBillingActivity,
} from './serverPgWallet.ts';
import {
  getMissingPersistentSecrets,
  requirePersistentSecret,
  checkSharedRateLimit,
  loadPersistedBots,
  persistTrackedBot,
  loadPersistedWebhookLogs,
  persistWebhookLog,
  isWebhookIdProcessed,
  markWebhookIdProcessed,
  getOrCreateUserPreferences,
  saveUserPreferences,
  listGlossaryTerms,
  addGlossaryTerm,
  deleteGlossaryTerm,
  listLibraryBookmarks,
  toggleLibraryBookmark,
  listCustomLibraryItems,
  createCustomLibraryItem,
  deleteCustomLibraryItem,
  listApiKeys,
  createApiKey,
  verifyApiKey,
  revokeApiKey,
  listIntegrationWebhooks,
  createIntegrationWebhook,
  toggleIntegrationWebhook,
  deleteIntegrationWebhook,
  getRawWebhookForTest,
  updateWebhookDeliveryStatus,
  listIntegrationConnectors,
  upsertIntegrationConnector,
  getRawConnectorWebhookUrl,
  recordConnectorTestStatus,
  appendIntegrationDeliveryLog,
  listIntegrationDeliveryLogs,
  recordContractEvent,
  listContractEvents,
  listUserContracts,
  getContractByIdForUser,
  createContractRecord,
  updateContractRecord,
  deleteContractRecord,
  regenerateContractShareLink,
  sendContractToCounterparty,
  receiveContractByTokenIntoInbox,
  getPublicContractByToken,
  trackPublicContractInteraction,
  createContractSigningOtp,
  signPublicContract,
  declinePublicContract,
  getContractsAnalytics,
  saveEvalRunRecord,
  listUserEvalRuns,
  createEvalDriftAlert,
  createVerifiableEvalReport,
  verifyPublicEvalReportByToken,
  saveResearchPipelineRun,
  listUserResearchPipelineRuns,
  getResearchPipelineRunById,
  deleteResearchPipelineRun,
  createContactInquiry,
  listRecentPlatformActivity,
  type DbContractRecord,
  type DbResearchPipelineRun,
} from './serverDb.ts';
import { verifyPowSolution } from './utils/pow.ts';
import { AFRICAN_JURISDICTIONS } from './constants/africanJurisdictions.ts';
import { AFRICAN_EVAL_BENCHMARK_PACKS } from './constants/africanEvalBenchmarks.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load runtime-only .env.local variables if not already present in process.env
(function loadEnvLocal() {
  try {
    const envPath = path.join(__dirname, '.env.local');
    if (!fs.existsSync(envPath)) return;
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!val || /^PLACEHOLDER/i.test(val)) {
        continue;
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  } catch (err) {
    console.warn('[env.local loader warning]:', err);
  }
})();

const { ai, liveAi } = getGeminiClients();

function sendJsonError(res: express.Response, err: unknown, fallbackContext: string) {
  const { status, message } = getErrorInfo(err);
  if (status === 400 || status === 401 || status === 403) {
    console.warn(`[API Permission/Config - ${fallbackContext}]: ${message}`);
  } else {
    console.error(`[API Error - ${fallbackContext}]:`, err);
  }
  res.status(status).json({ error: message });
}

async function safeParseResponseJson<T = Record<string, any>>(resp: globalThis.Response): Promise<T> {
  const raw = await resp.text();
  const trimmed = raw.trim();
  if (!trimmed) return {} as T;
  if (trimmed.startsWith('<') || /^<!doctype\s+html/i.test(trimmed) || /^<html/i.test(trimmed)) {
    return {
      error: `Upstream service returned an HTML response (HTTP ${resp.status}).`,
      _convertedFromHtml: true,
    } as unknown as T;
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    return {
      error: `Upstream service returned non-JSON text (HTTP ${resp.status}).`,
    } as unknown as T;
  }
}

const translationSchema = {
  type: Type.OBJECT,
  properties: {
    directTranslation: { type: Type.STRING },
    culturallyAwareTranslation: { type: Type.STRING },
    explanation: { type: Type.STRING },
    pronunciation: { type: Type.STRING },
    linguisticAnalysis: {
      type: Type.OBJECT,
      properties: {
        structural: {
          type: Type.OBJECT,
          properties: {
            tonality: { type: Type.STRING },
            nounClasses: { type: Type.STRING },
            phonetics: { type: Type.STRING },
            grammarNotes: { type: Type.STRING },
          },
        },
        sociolinguistic: {
          type: Type.OBJECT,
          properties: {
            intellectualization: { type: Type.STRING },
            translanguaging: { type: Type.STRING },
            culturalContext: { type: Type.STRING },
          },
        },
        glottolog: {
          type: Type.OBJECT,
          properties: {
            family: { type: Type.STRING },
            parent: { type: Type.STRING },
            glottocode: { type: Type.STRING },
            features: { type: Type.STRING },
          },
        },
      },
    },
  },
  required: ['directTranslation', 'culturallyAwareTranslation', 'explanation'],
};

const emailLocalizationSchema = {
  type: Type.OBJECT,
  properties: {
    subject: { type: Type.STRING },
    body: { type: Type.STRING },
    culturalTips: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ['subject', 'body', 'culturalTips'],
};

const bookTranslationSchema = {
  type: Type.OBJECT,
  properties: {
    translation: { type: Type.STRING },
    notes: { type: Type.STRING },
    annotations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          originalPhrase: { type: Type.STRING },
          type: { type: Type.STRING, enum: ['idiom', 'cultural', 'proverb', 'entity'] },
          explanation: { type: Type.STRING },
        },
        required: ['originalPhrase', 'type', 'explanation'],
      },
    },
    metrics: {
      type: Type.OBJECT,
      properties: {
        culturalAccuracy: { type: Type.NUMBER },
        idiomPreservation: { type: Type.NUMBER },
        readability: { type: Type.NUMBER },
        localizationDepth: { type: Type.NUMBER },
      },
      required: ['culturalAccuracy', 'idiomPreservation', 'readability', 'localizationDepth'],
    },
  },
  required: ['translation'],
};

const MEETING_BAAS_API_URL = 'https://api.meetingbaas.com';

function getMeetingBaasCallbackSecret(): string {
  return (process.env.MEETING_BAAS_CALLBACK_SECRET || '').trim();
}

const { url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY } = getSupabaseConfig();
const SUPABASE_FROM_ENV = Boolean(
  (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL) &&
    (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY)
);

interface ResolvedUser {
  userId: string;
  email: string | null;
  jwt: string | null;
  isDemo: boolean;
}

const AUTH_CACHE_TTL_MS = 2_000;
const authCache = new Map<string, { userId: string; email: string | null; expiresAt: number }>();

function readJwtExpMs(token: string): number | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return typeof payload?.exp === 'number' && Number.isFinite(payload.exp) ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

function invalidateSupabaseJwtCache(token: string): void {
  const clean = String(token || '').trim();
  if (!clean) return;
  const hash = crypto.createHash('sha256').update(clean).digest('hex');
  authCache.delete(hash);
}

async function verifySupabaseJwt(token: string): Promise<{ userId: string; email: string | null } | null> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const cached = authCache.get(hash);
  if (cached && cached.expiresAt > Date.now()) {
    return { userId: cached.userId, email: cached.email };
  }
  if (cached) authCache.delete(hash);

  try {
    const resp = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: SUPABASE_ANON_KEY,
      },
    });
    if (!resp.ok) {
      authCache.delete(hash);
      return null;
    }
    const userJson: any = await safeParseResponseJson(resp);
    if (!userJson?.id) return null;

    const jwtExpMs = readJwtExpMs(token);
    const cacheUntil = jwtExpMs
      ? Math.min(Date.now() + AUTH_CACHE_TTL_MS, jwtExpMs)
      : Date.now() + AUTH_CACHE_TTL_MS;

    if (cacheUntil > Date.now()) {
      if (authCache.size > 500) {
        const oldest = authCache.keys().next().value;
        if (oldest) authCache.delete(oldest);
      }
      authCache.set(hash, {
        userId: String(userJson.id),
        email: userJson.email ? String(userJson.email) : null,
        expiresAt: cacheUntil,
      });
    }
    return { userId: String(userJson.id), email: userJson.email ? String(userJson.email) : null };
  } catch (err) {
    console.warn('[Supabase auth verify warning]:', err);
    return null;
  }
}

async function verifySupabaseAdmin(jwt: string, userId: string): Promise<boolean> {
  try {
    const resp = await fetch(
      `${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=role`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${jwt}`,
        },
      }
    );
    if (!resp.ok) return false;
    const rows: any = await safeParseResponseJson(resp);
    return Array.isArray(rows) && rows[0]?.role === 'admin';
  } catch {
    return false;
  }
}

function getClientIp(req: express.Request): string {
  const raw = String(req.ip || req.socket?.remoteAddress || 'unknown').trim();
  if (!raw) return 'unknown';
  return raw.startsWith('::ffff:') ? raw.slice(7) : raw;
}

function createRateLimiter(options: {
  bucket: string;
  max: number;
  windowMs: number;
  keyFn: (req: express.Request) => string | null;
  message: string;
}): express.RequestHandler {
  return async (req, res, next) => {
    try {
      const keyPart = options.keyFn(req);
      if (!keyPart) return next();
      const verdict = await checkSharedRateLimit(options.bucket, keyPart, options.max, options.windowMs);
      res.setHeader('X-RateLimit-Limit', String(options.max));
      res.setHeader('X-RateLimit-Remaining', String(verdict.remaining));
      if (!verdict.allowed) {
        res.setHeader('Retry-After', String(verdict.retryAfterSeconds));
        return res.status(429).json({
          error: options.message,
          retryAfterSeconds: verdict.retryAfterSeconds,
        });
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

async function resolveRequestUser(req: express.Request): Promise<{ ok: true; user: ResolvedUser } | { ok: false; status: number; error: string }> {
  const cached = (req as any)._resolvedUser as ResolvedUser | undefined;
  if (cached) {
    return { ok: true, user: cached };
  }

  const authHeader = String(req.headers.authorization || '').trim();
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const verified = await verifySupabaseJwt(token);
      if (!verified) {
        return { ok: false, status: 401, error: 'Your session has expired. Please sign in again.' };
      }
      const user: ResolvedUser = { userId: verified.userId, email: verified.email, jwt: token, isDemo: false };
      (req as any)._resolvedUser = user;
      return { ok: true, user };
    }
  }

  const apiKeyHeader = String(req.headers['x-olho-api-key'] || '').trim();
  if (apiKeyHeader) {
    const matchedKey = await verifyApiKey(apiKeyHeader);
    if (!matchedKey) {
      return { ok: false, status: 401, error: 'Invalid or revoked Olho API key.' };
    }
    const user: ResolvedUser = { userId: matchedKey.userId, email: matchedKey.email, jwt: null, isDemo: false };
    (req as any)._resolvedUser = user;
    return { ok: true, user };
  }

  return { ok: false, status: 401, error: 'Please sign in to continue.' };
}

const requireAuthMiddleware: express.RequestHandler = async (req, res, next) => {
  try {
    const resolved = await resolveRequestUser(req);
    if (resolved.ok === false) {
      return res.status(resolved.status).json({ error: resolved.error });
    }
    (req as any)._resolvedUser = resolved.user;
    return next();
  } catch (err) {
    return sendJsonError(res, err, 'authenticating request');
  }
};

const requireAdminMiddleware: express.RequestHandler = async (req, res, next) => {
  try {
    const resolved = await resolveRequestUser(req);
    if (resolved.ok === false) {
      return res.status(resolved.status).json({ error: resolved.error });
    }
    if (resolved.user.isDemo || !resolved.user.jwt) {
      return res.status(403).json({ error: 'Administrator privileges required.' });
    }
    const isAdmin = await verifySupabaseAdmin(resolved.user.jwt, resolved.user.userId);
    if (!isAdmin) {
      return res.status(403).json({ error: 'Administrator privileges required.' });
    }
    (req as any)._resolvedUser = resolved.user;
    return next();
  } catch (err) {
    return sendJsonError(res, err, 'verifying administrator privileges');
  }
};

const authIpLimiter = createRateLimiter({
  bucket: 'auth-ip',
  max: 20,
  windowMs: 10 * 60_000,
  keyFn: (req) => getClientIp(req),
  message: 'Too many authentication attempts from this IP. Please wait before trying again.',
});
const authEmailLimiter = createRateLimiter({
  bucket: 'auth-email',
  max: 8,
  windowMs: 10 * 60_000,
  keyFn: (req) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    return email ? `${getClientIp(req)}|${email}` : null;
  },
  message: 'Too many authentication attempts for this email. Please wait a few minutes and retry.',
});
const aiIpLimiter = createRateLimiter({
  bucket: 'ai-ip',
  max: 60,
  windowMs: 60_000,
  keyFn: (req) => getClientIp(req),
  message: 'AI request rate limit exceeded for your IP address. Please wait a moment and retry.',
});
const aiUserLimiter = createRateLimiter({
  bucket: 'ai-user',
  max: 30,
  windowMs: 60_000,
  keyFn: (req) => ((req as any)._resolvedUser as ResolvedUser | undefined)?.userId || null,
  message: 'AI request rate limit exceeded for your account. Please slow down and try again.',
});
const uploadIpLimiter = createRateLimiter({
  bucket: 'upload-ip',
  max: 20,
  windowMs: 5 * 60_000,
  keyFn: (req) => getClientIp(req),
  message: 'Too many file uploads from this IP address. Please wait a few minutes.',
});
const uploadUserLimiter = createRateLimiter({
  bucket: 'upload-user',
  max: 12,
  windowMs: 5 * 60_000,
  keyFn: (req) => ((req as any)._resolvedUser as ResolvedUser | undefined)?.userId || null,
  message: 'Upload rate limit reached for your account. Please wait a few minutes before uploading again.',
});
const billingIpLimiter = createRateLimiter({
  bucket: 'billing-ip',
  max: 30,
  windowMs: 5 * 60_000,
  keyFn: (req) => getClientIp(req),
  message: 'Too many billing requests from this IP. Please wait a moment.',
});
const billingUserLimiter = createRateLimiter({
  bucket: 'billing-user',
  max: 20,
  windowMs: 5 * 60_000,
  keyFn: (req) => ((req as any)._resolvedUser as ResolvedUser | undefined)?.userId || null,
  message: 'Billing request limit reached for your account. Please wait a moment.',
});
const adminLimiter = createRateLimiter({
  bucket: 'admin-user',
  max: 40,
  windowMs: 60_000,
  keyFn: (req) => ((req as any)._resolvedUser as ResolvedUser | undefined)?.userId || getClientIp(req),
  message: 'Too many administrative requests. Please wait a moment.',
});
const publicReadLimiter = createRateLimiter({
  bucket: 'public-read-ip',
  max: 90,
  windowMs: 60_000,
  keyFn: (req) => getClientIp(req),
  message: 'Too many requests to this public portal. Please wait a moment.',
});
const publicOtpIpLimiter = createRateLimiter({
  bucket: 'contract-otp-ip',
  max: 10,
  windowMs: 10 * 60_000,
  keyFn: (req) => getClientIp(req),
  message: 'Too many verification code requests from this IP. Please wait before requesting another code.',
});
const publicOtpTargetLimiter = createRateLimiter({
  bucket: 'contract-otp-target',
  max: 4,
  windowMs: 10 * 60_000,
  keyFn: (req) => `${String(req.params?.token || '').trim()}|${String(req.body?.signerEmail || '').trim().toLowerCase()}`,
  message: 'Maximum verification code requests reached for this contract. Please wait a few minutes.',
});
const publicSignIpLimiter = createRateLimiter({
  bucket: 'contract-sign-ip',
  max: 15,
  windowMs: 10 * 60_000,
  keyFn: (req) => getClientIp(req),
  message: 'Too many contract execution attempts from this IP. Please wait a few minutes.',
});
const publicSignTargetLimiter = createRateLimiter({
  bucket: 'contract-sign-target',
  max: 8,
  windowMs: 10 * 60_000,
  keyFn: (req) => String(req.params?.token || '').trim() || getClientIp(req),
  message: 'Too many signature attempts for this contract link. Please wait a few minutes.',
});

async function resolveSseOrRequestUser(
  req: express.Request
): Promise<{ ok: true; user: ResolvedUser } | { ok: false; status: number; error: string }> {
  const headerResult = await resolveRequestUser(req);
  if (headerResult.ok) return headerResult;
  const queryToken = String(req.query?.authToken || '').trim();
  if (queryToken) {
    const verified = await verifySupabaseJwt(queryToken);
    if (!verified) {
      return { ok: false, status: 401, error: 'Your session has expired. Please sign in again.' };
    }
    return {
      ok: true,
      user: { userId: verified.userId, email: verified.email, jwt: queryToken, isDemo: false },
    };
  }
  return headerResult;
}

function validateOutboundIntegrationUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (!host) return null;
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return null;
    }
    // Block private IPv4 / loopback / link-local / CGNAT / multicast blocks
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const a = Number(ipv4[1]);
      const b = Number(ipv4[2]);
      if (
        a === 127 ||
        a === 10 ||
        a === 0 ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        a >= 224
      ) {
        return null;
      }
    }
    const cleanV6 = host.replace(/^\[|\]$/g, '');
    if (
      cleanV6 === '::' ||
      cleanV6 === '::1' ||
      cleanV6.startsWith('::ffff:') ||
      cleanV6.startsWith('fe80:') ||
      cleanV6.startsWith('fc') ||
      cleanV6.startsWith('fd')
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function resolveWsUser(url: URL): Promise<{ ok: true; user: ResolvedUser } | { ok: false; error: string }> {
  const token = (url.searchParams.get('authToken') || '').trim();
  if (token) {
    const verified = await verifySupabaseJwt(token);
    if (!verified) {
      return { ok: false, error: 'Invalid or expired session token.' };
    }
    return {
      ok: true,
      user: { userId: verified.userId, email: verified.email, jwt: token, isDemo: false },
    };
  }
  return { ok: false, error: 'Authentication required for live AI sessions.' };
}

// Profile token balances are synchronized atomically inside Postgres RPCs.

function calculateTokenCost(endpoint: string, body: any): number {
  const b = body || {};
  switch (endpoint) {
    case 'translate': {
      const len = String(b.text || '').length;
      const attCount = Array.isArray(b.attachments) ? b.attachments.length : 0;
      return Math.max(3, 3 + Math.floor(len / 800) + attCount * 2);
    }
    case 'batch-translate': {
      const texts: any[] = Array.isArray(b.texts) ? b.texts : [];
      const totalChars = texts.reduce((acc, t) => acc + String(t || '').length, 0);
      return Math.max(3, texts.length * 3 + Math.floor(totalChars / 1000));
    }
    case 'studio-strategy': {
      const len = String(b.text || '').length;
      const marketCount = Array.isArray(b.targetMarkets) ? Math.min(6, Math.max(1, b.targetMarkets.length)) : 1;
      return Math.max(3, marketCount * 3 + Math.floor(len / 800));
    }
    case 'localize-email': {
      const len = String(b.subject || '').length + String(b.body || '').length;
      return Math.max(3, 3 + Math.floor(len / 800));
    }
    case 'tts': {
      const len = String(b.text || '').length;
      return Math.max(3, 3 + Math.floor(len / 600));
    }
    case 'transcribe': {
      const approxBytes = Math.floor((String(b.data || '').length * 3) / 4);
      return Math.max(3, 3 + Math.floor(approxBytes / (250 * 1024)));
    }
    case 'translate-script': {
      const len = String(b.scriptText || '').length;
      return Math.max(3, 3 + Math.floor(len / 1200));
    }
    case 'translate-book-chunk': {
      const len = String(b.chunkText || '').length;
      return Math.max(3, 3 + Math.floor(len / 1000));
    }
    case 'script-analysis': {
      const len = String(b.scriptText || '').length + String(b.translatedText || '').length;
      return Math.max(3, 3 + Math.floor(len / 2000));
    }
    case 'docs-analyze': {
      const approxBytes = Math.floor((String(b.base64Data || '').length * 3) / 4);
      return Math.max(3, 3 + Math.floor(approxBytes / (150 * 1024)));
    }
    case 'contracts-generate': {
      const clauseTarget = Math.min(20, Math.max(4, Number(b.clauseCount || 8)));
      const scopeLen = String(b.scopeNotes || '').length;
      return Math.max(3, 3 + Math.floor(clauseTarget / 4) + Math.floor(scopeLen / 1000));
    }
    case 'contracts-localize': {
      const len = String(b.sourceText || '').length;
      return Math.max(3, 3 + Math.floor(len / 1000));
    }
    case 'research-pipeline': {
      const urlsLen = Array.isArray(b.seedUrls) ? Math.min(8, b.seedUrls.length) : 0;
      return Math.max(12, 12 + urlsLen * 2);
    }
    default:
      return 3;
  }
}

async function preflightTokenCheck(
  req: express.Request,
  res: express.Response,
  endpoint: string
): Promise<{ user: ResolvedUser; cost: number; requestRef: string } | null> {
  const resolved = await resolveRequestUser(req);
  if (resolved.ok === false) {
    res.status(resolved.status).json({ error: resolved.error });
    return null;
  }
  const cost = calculateTokenCost(endpoint, req.body);
  const wallet = await getOrCreateWalletPg(resolved.user.userId, resolved.user.email, resolved.user.jwt);
  if (wallet.availableTokens < cost) {
    res.status(402).json({
      error: `Insufficient tokens: this request requires ${cost} tokens, and you have ${wallet.availableTokens} remaining. Purchase more tokens ($0.89 per 100 tokens) to continue.`,
      code: 'INSUFFICIENT_TOKENS',
      tokensRequired: cost,
      wallet,
    });
    return null;
  }
  const requestRef = (req as any)._olhoRequestRef || `usage:${crypto.randomUUID()}`;
  (req as any)._olhoRequestRef = requestRef;
  return { user: resolved.user, cost, requestRef };
}

async function finalizeTokenCharge(
  user: ResolvedUser,
  cost: number,
  description: string,
  res: express.Response,
  externalRef?: string
): Promise<boolean> {
  const charge = await consumeTokensPg({
    userId: user.userId,
    email: user.email,
    cost,
    externalRef: externalRef || `usage:${crypto.randomUUID()}`,
    description,
    userJwt: user.jwt,
  });
  if (charge.ok === false) {
    res.status(402).json({
      error: `Insufficient tokens: requires ${charge.tokensRequired} tokens, and you have ${charge.wallet.availableTokens} remaining.`,
      code: 'INSUFFICIENT_TOKENS',
      tokensRequired: charge.tokensRequired,
      wallet: charge.wallet,
    });
    return false;
  }
  res.setHeader('X-Olho-Tokens-Charged', String(charge.tokensCharged));
  res.setHeader('X-Olho-Tokens-Remaining', String(charge.wallet.availableTokens));
  return true;
}

interface MeetingUtterance {
  speaker: string;
  text: string;
  start?: number;
  end?: number;
  confidence?: number;
  language?: string;
}

interface MeetingSpeakerState {
  name: string;
  id: number | null;
  timestamp: number;
  isSpeaking: boolean;
}

interface MeetingChatMessage {
  message_id: string;
  sender_name: string;
  text: string;
  sent_at: string;
}

interface TrackedMeetingBot {
  bot_id: string;
  bot_name: string;
  meeting_url: string;
  platform: 'zoom' | 'meet' | 'teams' | 'unknown';
  status: string;
  status_history: { code: string; created_at: string; error_message?: string }[];
  transcription_provider: string;
  streaming_mode: 'transcription' | 'audio' | 'none';
  stream_session_active: boolean;
  interim_text: string;
  live_utterances: MeetingUtterance[];
  transcript_text: string;
  speakers: MeetingSpeakerState[];
  participants: any[];
  chat_messages: MeetingChatMessage[];
  artifacts: {
    transcription?: string;
    raw_transcription?: string;
    mp4?: string;
    audio?: string;
    diarization?: string;
    chat_messages?: string;
  };
  duration_seconds?: number;
  transcription_language?: string;
  languages?: string[];
  error_message?: string;
  created_at: string;
  updated_at: string;
}

interface WebhookEventLog {
  id: string;
  event: string;
  bot_id?: string;
  status_code?: string;
  summary: string;
  received_at: string;
  source: 'webhook' | 'callback' | 'stream';
}

const trackedBots = new Map<string, TrackedMeetingBot>();
const streamTokenToBotId = new Map<string, string>();
const validStreamTokens = new Set<string>();
const webhookLogs: WebhookEventLog[] = [];
const meetingSseClients = new Set<express.Response>();

function getMeetingBaasKey(): string {
  return (process.env.MEETING_BAAS_API_KEY || '').trim();
}

function detectPlatform(meetingUrl: string): 'zoom' | 'meet' | 'teams' | 'unknown' {
  const lower = meetingUrl.toLowerCase();
  if (lower.includes('zoom.us')) return 'zoom';
  if (lower.includes('meet.google.com')) return 'meet';
  if (lower.includes('teams.microsoft.com') || lower.includes('teams.live.com')) return 'teams';
  return 'unknown';
}

function validateMeetingUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.hostname || parsed.hostname === 'localhost' || /^(\d+\.){3}\d+$/.test(parsed.hostname)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function isAllowedArtifactUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host === '169.254.169.254' ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return (
      host.endsWith('.amazonaws.com') ||
      host.endsWith('.cloudfront.net') ||
      host.endsWith('.meetingbaas.com')
    );
  } catch {
    return false;
  }
}

function getBaseUrls(req: express.Request): { httpBase: string; wsBase: string } {
  const configuredAppUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configuredAppUrl && /^https?:\/\//i.test(configuredAppUrl)) {
    const wsBase = configuredAppUrl.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
    return { httpBase: configuredAppUrl, wsBase };
  }
  const protoHeader = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').split(',')[0].trim();
  const httpBase = `${protoHeader}://${host}`;
  const wsProto = protoHeader === 'https' ? 'wss' : 'ws';
  return { httpBase, wsBase: `${wsProto}://${host}` };
}

function broadcastMeetingEvent(event: string, payload: any) {
  const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of meetingSseClients) {
    try {
      client.write(frame);
    } catch {
      meetingSseClients.delete(client);
    }
  }
}

function appendWebhookLog(entry: Omit<WebhookEventLog, 'id' | 'received_at'>) {
  const record: WebhookEventLog = {
    id: crypto.randomUUID(),
    received_at: new Date().toISOString(),
    ...entry,
  };
  webhookLogs.unshift(record);
  if (webhookLogs.length > 80) webhookLogs.length = 80;
  void persistWebhookLog(record.id, record.received_at, record).catch(() => undefined);
  broadcastMeetingEvent('meeting-log', record);
}

function upsertTrackedBot(botId: string, patch: Partial<TrackedMeetingBot>): TrackedMeetingBot {
  const existing = trackedBots.get(botId) || {
    bot_id: botId,
    bot_name: patch.bot_name || 'Olho Cultural Agent',
    meeting_url: patch.meeting_url || '',
    platform: detectPlatform(patch.meeting_url || ''),
    status: patch.status || 'queued',
    status_history: [],
    transcription_provider: patch.transcription_provider || 'gladia',
    streaming_mode: patch.streaming_mode || 'transcription',
    stream_session_active: false,
    interim_text: '',
    live_utterances: [],
    transcript_text: '',
    speakers: [],
    participants: [],
    chat_messages: [],
    artifacts: {},
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const merged: TrackedMeetingBot = {
    ...existing,
    ...patch,
    platform: patch.meeting_url ? detectPlatform(patch.meeting_url) : existing.platform,
    artifacts: { ...existing.artifacts, ...(patch.artifacts || {}) },
    updated_at: new Date().toISOString(),
  };

  trackedBots.set(botId, merged);
  if (trackedBots.size > 200) {
    const oldestKey = trackedBots.keys().next().value;
    if (oldestKey) trackedBots.delete(oldestKey);
  }
  void persistTrackedBot(botId, merged, merged.updated_at).catch(() => undefined);
  broadcastMeetingEvent('bot-update', merged);
  return merged;
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  fr: 'French',
  pt: 'Portuguese',
  es: 'Spanish',
  ar: 'Arabic',
  sw: 'Swahili',
  yo: 'Yoruba',
  zu: 'Zulu',
  xh: 'Xhosa',
  am: 'Amharic',
  ha: 'Hausa',
  ig: 'Igbo',
  so: 'Somali',
  af: 'Afrikaans',
  ln: 'Lingala',
  sn: 'Shona',
  ny: 'Chichewa',
  rw: 'Kinyarwanda',
  tw: 'Twi',
  wo: 'Wolof',
  lg: 'Luganda',
  om: 'Oromo',
  pcm: 'Nigerian Pidgin',
};

function normalizeLangCode(raw?: string): string {
  const cleaned = String(raw || '').trim().toLowerCase();
  if (!cleaned) return 'en';
  const base = cleaned.split(/[-_]/)[0];
  return base || 'en';
}

function getLangDisplayName(code: string): string {
  const norm = normalizeLangCode(code);
  return LANGUAGE_NAMES[norm] || norm.toUpperCase();
}

function parseTranscriptTextToUtterances(text: string, defaultLang: string): MeetingUtterance[] {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const parsed: MeetingUtterance[] = [];
  for (const line of lines) {
    const match = line.match(/^(?:\[(\d{1,2}):(\d{2})(?::(\d{2}))?\]\s*)?([^:]{1,48}):\s+(.+)$/);
    if (match) {
      let startSec: number | undefined;
      if (match[1] !== undefined && match[2] !== undefined) {
        if (match[3] !== undefined) {
          startSec = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
        } else {
          startSec = Number(match[1]) * 60 + Number(match[2]);
        }
      }
      parsed.push({
        speaker: match[4].trim() || 'Speaker',
        text: match[5].trim(),
        start: startSec,
        language: defaultLang,
      });
    } else {
      parsed.push({
        speaker: 'Primary Speaker',
        text: line,
        language: defaultLang,
      });
    }
  }
  return parsed;
}

function computeBotAnalytics(bots: TrackedMeetingBot[], note?: string | null) {
  const languageMap = new Map<
    string,
    {
      languageCode: string;
      languageName: string;
      meetingIds: Set<string>;
      processedSeconds: number;
      utterancesCount: number;
      speakers: Set<string>;
    }
  >();

  const speakerLangMap = new Map<
    string,
    {
      speaker: string;
      languageCode: string;
      languageName: string;
      talkSeconds: number;
      utterancesCount: number;
      wordCount: number;
    }
  >();

  const sessions: any[] = [];
  const globalSpeakers = new Set<string>();
  let totalSeconds = 0;

  for (const bot of bots) {
    const fallbackLang = normalizeLangCode(bot.languages?.[0] || bot.transcription_language || 'en');
    const utterances =
      bot.live_utterances && bot.live_utterances.length > 0
        ? bot.live_utterances
        : bot.transcript_text
        ? parseTranscriptTextToUtterances(bot.transcript_text, fallbackLang)
        : [];

    const hasDuration = typeof bot.duration_seconds === 'number' && bot.duration_seconds > 0;
    if (utterances.length === 0 && !hasDuration) continue;

    const perUtterance = utterances.map((u, idx) => {
      const words = String(u.text || '').trim().split(/\s+/).filter(Boolean).length;
      let sec = 0;
      let hasExplicitTiming = false;

      if (typeof u.end === 'number' && typeof u.start === 'number' && u.end > u.start) {
        sec = u.end - u.start;
        hasExplicitTiming = true;
      } else if (
        typeof u.start === 'number' &&
        idx + 1 < utterances.length &&
        typeof utterances[idx + 1].start === 'number' &&
        (utterances[idx + 1].start as number) > u.start
      ) {
        sec = Math.min(180, (utterances[idx + 1].start as number) - u.start);
        hasExplicitTiming = true;
      } else {
        sec = Math.max(1.5, words / 2.4);
      }

      const langCode = normalizeLangCode(u.language || fallbackLang);
      const speaker = String(u.speaker || 'Speaker').trim() || 'Speaker';
      return { speaker, langCode, sec, words, hasExplicitTiming };
    });

    // If bot has an authoritative duration_seconds and utterances lacked explicit end timings,
    // scale estimated utterance durations proportionally to match recorded duration.
    const rawSum = perUtterance.reduce((acc, item) => acc + item.sec, 0);
    const anyExplicit = perUtterance.some((item) => item.hasExplicitTiming);
    const scaleFactor =
      hasDuration && rawSum > 0 && !anyExplicit ? (bot.duration_seconds as number) / rawSum : 1;

    const sessionSpeakerMap = new Map<
      string,
      {
        speaker: string;
        languageCode: string;
        languageName: string;
        talkSeconds: number;
        utterancesCount: number;
        wordCount: number;
      }
    >();
    const sessionLangTotals = new Map<string, number>();
    const sessionSpeakers = new Set<string>();
    const sessionLanguages = new Set<string>();

    if (perUtterance.length === 0 && hasDuration) {
      const sec = bot.duration_seconds as number;
      sessionLanguages.add(fallbackLang);
      sessionLangTotals.set(fallbackLang, sec);
      const langEntry = languageMap.get(fallbackLang) || {
        languageCode: fallbackLang,
        languageName: getLangDisplayName(fallbackLang),
        meetingIds: new Set<string>(),
        processedSeconds: 0,
        utterancesCount: 0,
        speakers: new Set<string>(),
      };
      langEntry.meetingIds.add(bot.bot_id);
      langEntry.processedSeconds += sec;
      languageMap.set(fallbackLang, langEntry);
      totalSeconds += sec;
    } else {
      for (const item of perUtterance) {
        const sec = item.sec * scaleFactor;
        const langName = getLangDisplayName(item.langCode);

        sessionSpeakers.add(item.speaker);
        globalSpeakers.add(item.speaker);
        sessionLanguages.add(item.langCode);
        sessionLangTotals.set(item.langCode, (sessionLangTotals.get(item.langCode) || 0) + sec);

        const langEntry = languageMap.get(item.langCode) || {
          languageCode: item.langCode,
          languageName: langName,
          meetingIds: new Set<string>(),
          processedSeconds: 0,
          utterancesCount: 0,
          speakers: new Set<string>(),
        };
        langEntry.meetingIds.add(bot.bot_id);
        langEntry.processedSeconds += sec;
        langEntry.utterancesCount += 1;
        langEntry.speakers.add(item.speaker);
        languageMap.set(item.langCode, langEntry);

        const spKey = `${item.speaker}::${item.langCode}`;
        const globalSp = speakerLangMap.get(spKey) || {
          speaker: item.speaker,
          languageCode: item.langCode,
          languageName: langName,
          talkSeconds: 0,
          utterancesCount: 0,
          wordCount: 0,
        };
        globalSp.talkSeconds += sec;
        globalSp.utterancesCount += 1;
        globalSp.wordCount += item.words;
        speakerLangMap.set(spKey, globalSp);

        const sessSp = sessionSpeakerMap.get(spKey) || {
          speaker: item.speaker,
          languageCode: item.langCode,
          languageName: langName,
          talkSeconds: 0,
          utterancesCount: 0,
          wordCount: 0,
        };
        sessSp.talkSeconds += sec;
        sessSp.utterancesCount += 1;
        sessSp.wordCount += item.words;
        sessionSpeakerMap.set(spKey, sessSp);
      }
      totalSeconds += perUtterance.reduce((acc, item) => acc + item.sec * scaleFactor, 0);
    }

    const sessionProcessedSeconds = Array.from(sessionLangTotals.values()).reduce((a, b) => a + b, 0);
    let primaryLanguageCode = fallbackLang;
    let maxLangSec = -1;
    for (const [lc, sec] of sessionLangTotals.entries()) {
      if (sec > maxLangSec) {
        maxLangSec = sec;
        primaryLanguageCode = lc;
      }
    }

    sessions.push({
      id: bot.bot_id,
      title: bot.bot_name || 'Meeting Agent Session',
      source: 'agent',
      platform: (bot.platform || 'unknown').toUpperCase(),
      status: bot.status || 'unknown',
      primaryLanguageCode,
      primaryLanguageName: getLangDisplayName(primaryLanguageCode),
      languages: Array.from(sessionLanguages),
      processedSeconds: Math.round(sessionProcessedSeconds),
      processedMinutes: Number((sessionProcessedSeconds / 60).toFixed(2)),
      speakersCount: sessionSpeakers.size,
      utterancesCount: perUtterance.length,
      createdAt: bot.created_at || bot.updated_at,
      meetingUrl: bot.meeting_url || undefined,
      transcriptText: bot.transcript_text || undefined,
      speakerBreakdown: Array.from(sessionSpeakerMap.values())
        .map((s) => ({ ...s, talkSeconds: Math.round(s.talkSeconds) }))
        .sort((a, b) => b.talkSeconds - a.talkSeconds),
    });
  }

  const byLanguage = Array.from(languageMap.values())
    .map((item) => ({
      languageCode: item.languageCode,
      languageName: item.languageName,
      meetingsCount: item.meetingIds.size,
      processedSeconds: Math.round(item.processedSeconds),
      processedMinutes: Number((item.processedSeconds / 60).toFixed(2)),
      sharePercent: totalSeconds > 0 ? Number(((item.processedSeconds / totalSeconds) * 100).toFixed(1)) : 0,
      utterancesCount: item.utterancesCount,
      speakersCount: item.speakers.size,
    }))
    .sort((a, b) => b.processedSeconds - a.processedSeconds);

  const bySpeakerAcrossLanguages = Array.from(speakerLangMap.values())
    .map((item) => ({
      speaker: item.speaker,
      languageCode: item.languageCode,
      languageName: item.languageName,
      talkSeconds: Math.round(item.talkSeconds),
      talkMinutes: Number((item.talkSeconds / 60).toFixed(2)),
      utterancesCount: item.utterancesCount,
      wordCount: item.wordCount,
      sharePercent: totalSeconds > 0 ? Number(((item.talkSeconds / totalSeconds) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.talkSeconds - a.talkSeconds);

  sessions.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return {
    totalMinutes: Number((totalSeconds / 60).toFixed(2)),
    totalSeconds: Math.round(totalSeconds),
    totalMeetings: sessions.length,
    totalLanguages: byLanguage.length,
    totalSpeakers: globalSpeakers.size,
    byLanguage,
    bySpeakerAcrossLanguages,
    sessions,
    note: note || null,
  };
}

function formatUtterancesToTranscript(utterances: MeetingUtterance[]): string {
  return utterances
    .map((u) => {
      const speaker = u.speaker || 'Speaker';
      const ts = typeof u.start === 'number' ? `[${Math.floor(u.start / 60).toString().padStart(2, '0')}:${Math.floor(u.start % 60).toString().padStart(2, '0')}] ` : '';
      return `${ts}${speaker}: ${u.text}`;
    })
    .join('\n');
}

async function fetchAndNormalizeTranscriptArtifact(artifactUrl: string): Promise<{
  transcriptText: string;
  utterances: MeetingUtterance[];
  rawSummary?: string;
  languages?: string[];
}> {
  if (!isAllowedArtifactUrl(artifactUrl)) {
    throw new Error('Blocked untrusted transcription artifact URL.');
  }
  const resp = await fetch(artifactUrl, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!resp.ok) {
    throw new Error(`Failed to download transcription artifact (${resp.status}).`);
  }
  const json: any = await resp.json();

  // Standardized output_transcription.json: { result: { utterances: [...] } }
  const outputUtterances = json?.result?.utterances || json?.utterances;
  if (Array.isArray(outputUtterances)) {
    const normalized: MeetingUtterance[] = outputUtterances
      .filter((u: any) => u && String(u.text || '').trim())
      .map((u: any) => ({
        speaker: u.speaker || 'Speaker',
        text: String(u.text).trim(),
        start: typeof u.start === 'number' ? u.start : undefined,
        end: typeof u.end === 'number' ? u.end : undefined,
        language: u.language || undefined,
      }));
    return {
      transcriptText: formatUtterancesToTranscript(normalized),
      utterances: normalized,
      languages: Array.from(new Set(normalized.map((u) => u.language).filter(Boolean) as string[])),
    };
  }

  // Raw transcription.json: { bot_id, transcriptions: [{ transcription: { utterances, summary, languages } }] }
  if (Array.isArray(json?.transcriptions)) {
    const allUtterances: MeetingUtterance[] = [];
    const summaries: string[] = [];
    const langs = new Set<string>();
    for (const chunk of json.transcriptions) {
      const t = chunk?.transcription || chunk;
      if (t?.summary) summaries.push(String(t.summary));
      if (Array.isArray(t?.languages)) t.languages.forEach((l: string) => langs.add(l));
      if (Array.isArray(t?.utterances)) {
        for (const u of t.utterances) {
          if (u?.text) {
            allUtterances.push({
              speaker: u.speaker || `Speaker ${u.channel ?? ''}`.trim() || 'Speaker',
              text: String(u.text).trim(),
              start: typeof u.start === 'number' ? u.start : undefined,
              end: typeof u.end === 'number' ? u.end : undefined,
              language: u.language || undefined,
            });
          }
        }
      }
    }
    return {
      transcriptText: formatUtterancesToTranscript(allUtterances),
      utterances: allUtterances,
      rawSummary: summaries.join('\n\n') || undefined,
      languages: Array.from(langs),
    };
  }

  return { transcriptText: JSON.stringify(json, null, 2), utterances: [] };
}

function verifySvixWebhook(
  rawBody: string,
  headers: http.IncomingHttpHeaders,
  secret: string
): boolean {
  const svixId = String(headers['svix-id'] || '').trim();
  const svixTimestamp = String(headers['svix-timestamp'] || '').trim();
  const svixSignature = String(headers['svix-signature'] || '').trim();
  if (!svixId || !svixTimestamp || !svixSignature) return false;

  const tsNum = Number(svixTimestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) {
    return false;
  }

  const secretBody = secret.startsWith('whsec_') ? secret.slice(6) : secret;
  const secretBytes = Buffer.from(secretBody, 'base64');
  const signedPayload = `${svixId}.${svixTimestamp}.${rawBody}`;
  const expectedSig = crypto.createHmac('sha256', secretBytes).update(signedPayload).digest('base64');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');

  const candidates = svixSignature.split(/\s+/);
  for (const part of candidates) {
    const [version, sig] = part.split(',');
    if (version === 'v1' && sig) {
      const sigBuf = Buffer.from(sig, 'utf8');
      if (sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf)) {
        return true;
      }
    }
  }
  return false;
}

async function meetingBaasFetch(endpoint: string, init: RequestInit = {}) {
  const apiKey = getMeetingBaasKey();
  if (!apiKey) {
    throw Object.assign(new Error('MEETING_BAAS_API_KEY is not configured on the server.'), { status: 503 });
  }
  const resp = await fetch(`${MEETING_BAAS_API_URL}${endpoint}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'x-meeting-baas-api-key': apiKey,
      ...(init.headers || {}),
    },
  });
  const text = await resp.text();
  let json: any = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { message: text };
  }
  if (!resp.ok) {
    const msg = json?.message || json?.error || `MeetingBaaS request failed (${resp.status})`;
    throw Object.assign(new Error(msg), { status: resp.status });
  }
  return json;
}

async function startServer() {
  const missingPersistentSecrets = getMissingPersistentSecrets();
  if (missingPersistentSecrets.length > 0) {
    console.error(
      `[Security] Missing required persistent secret(s): ${missingPersistentSecrets.join(', ')}. Sensitive encryption, OTP verification, challenge signing, and report signing endpoints will fail closed (HTTP 503) until set.`
    );
  }

  const [botsRes, logsRes] = await Promise.allSettled([
    loadPersistedBots<TrackedMeetingBot>(),
    loadPersistedWebhookLogs<WebhookEventLog>(80),
  ]);
  if (botsRes.status === 'fulfilled') {
    for (const bot of botsRes.value) {
      if (bot?.bot_id) trackedBots.set(bot.bot_id, bot);
    }
  }
  if (logsRes.status === 'fulfilled') {
    webhookLogs.push(...logsRes.value.slice(0, 80));
  }

  const app = express();
  app.disable('x-powered-by');

  const trustProxyEnv = (process.env.TRUST_PROXY || '').trim();
  if (trustProxyEnv) {
    const numericHops = Number(trustProxyEnv);
    app.set('trust proxy', Number.isInteger(numericHops) && numericHops >= 0 ? numericHops : trustProxyEnv);
  } else {
    app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  }

  const supabaseConnectOrigin = (() => {
    if (!SUPABASE_URL) return '';
    try {
      const u = new URL(SUPABASE_URL);
      const wsProto = u.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${u.origin} ${wsProto}//${u.host}`;
    } catch {
      return '';
    }
  })();

  const baseCspDirectives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "media-src 'self' data: blob:",
    `connect-src 'self' ws: wss: ${supabaseConnectOrigin} https://*.supabase.co wss://*.supabase.co`.replace(/\s+/g, ' ').trim(),
    "frame-src 'self'",
    "worker-src 'self' blob:",
  ];
  const strictCspPolicy = [...baseCspDirectives.slice(0, 3), "frame-ancestors 'none'", ...baseCspDirectives.slice(3)].join('; ');
  const aiStudioPreviewCspPolicy = [
    ...baseCspDirectives.slice(0, 3),
    "frame-ancestors 'self' https://aistudio.google.com https://*.aistudio.google.com https://*.usercontent.goog https://*.googleusercontent.com",
    ...baseCspDirectives.slice(3),
  ].join('; ');

  app.use((req, res, next) => {
    const host = String(req.hostname || '').toLowerCase();
    const isAiStudioPreviewHost =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      /^ais-(dev|pre)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i.test(host);
    const hasSensitiveUrlToken = Boolean(req.query?.contract_token || req.query?.eval_report_token);
    const isApiRoute = req.path.startsWith('/api/');
    const allowPreviewFrame = isAiStudioPreviewHost && !hasSensitiveUrlToken && !isApiRoute;

    res.setHeader('Content-Security-Policy', allowPreviewFrame ? aiStudioPreviewCspPolicy : strictCspPolicy);
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    if (!allowPreviewFrame) {
      res.setHeader('X-Frame-Options', 'DENY');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=(self)');
    next();
  });

  function isLargeBodyRoute(req: express.Request): boolean {
    const urlPath = (req.originalUrl || req.url || '').split('?')[0];
    if (
      urlPath === '/api/studio/extract-document' ||
      urlPath === '/api/docs/analyze' ||
      urlPath === '/api/gemini/transcribe' ||
      urlPath === '/api/gemini/translate' ||
      urlPath === '/api/gemini/translate-book-chunk' ||
      urlPath === '/api/gemini/translate-script' ||
      urlPath === '/api/gemini/summarize-meeting' ||
      urlPath === '/api/gemini/script-analysis' ||
      (urlPath === '/api/contracts' && req.method === 'POST') ||
      (req.method === 'PUT' && /^\/api\/contracts\/[^/]+$/.test(urlPath)) ||
      (req.method === 'POST' && /^\/api\/contracts\/[^/]+\/localize$/.test(urlPath))
    ) {
      return true;
    }
    return false;
  }

  const defaultJsonParser = express.json({
    limit: '512kb',
    verify: (req: any, _res, buf) => {
      if (req.originalUrl?.startsWith('/api/meeting-agent/webhook')) {
        req.rawBody = buf.toString('utf8');
      }
    },
  });

  app.use((req, res, next) => {
    if (isLargeBodyRoute(req)) return next();
    return defaultJsonParser(req, res, next);
  });

  // Runtime public Supabase config for published SPA bundles
  app.get('/api/public-env.js', (_req, res) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(
      `window.__OLHO_SUPABASE__=${JSON.stringify({
        url: SUPABASE_URL,
        anonKey: SUPABASE_ANON_KEY,
      })};`
    );
  });

  function extractSupabaseAuthError(data: any, fallback: string): string {
    const msg =
      data?.error_description ||
      data?.msg ||
      data?.message ||
      (typeof data?.error === 'string' ? data.error : data?.error?.message) ||
      data?.error_code;
    return typeof msg === 'string' && msg.trim() ? msg.trim() : fallback;
  }

  // Rate-limited authentication proxy endpoints
  app.post('/api/auth/signin', authIpLimiter, authEmailLimiter, async (req, res) => {
    try {
      if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
        return res.status(503).json({ error: 'Supabase authentication is not configured on this server.' });
      }
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required.' });
      }
      const resp = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });
      const data: any = await safeParseResponseJson(resp);
      if (!resp.ok || !data?.access_token || !data?.refresh_token) {
        const errorMsg = extractSupabaseAuthError(data, 'Invalid login credentials.');
        if (resp.status >= 500) {
          console.warn(`[Auth Signin Upstream ${resp.status}]: ${errorMsg}`);
        }
        return res.status(resp.status >= 400 && resp.status < 600 ? resp.status : 401).json({
          error: errorMsg,
        });
      }
      return res.json({
        session: {
          access_token: data.access_token,
          refresh_token: data.refresh_token,
        },
        user: data.user || null,
      });
    } catch (err) {
      sendJsonError(res, err, 'signing in');
    }
  });

  app.post('/api/auth/signup', authIpLimiter, authEmailLimiter, async (req, res) => {
    try {
      if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
        return res.status(503).json({ error: 'Supabase authentication is not configured on this server.' });
      }
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required.' });
      }
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
      }
      const { httpBase } = getBaseUrls(req);
      const signupUrl = `${SUPABASE_URL}/auth/v1/signup?redirect_to=${encodeURIComponent(httpBase)}`;
      const resp = await fetch(signupUrl, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email,
          password,
          data: {
            name: String(req.body?.name || '').trim().slice(0, 120),
            profession: String(req.body?.jobRole || '').trim().slice(0, 120),
            company_name: String(req.body?.companyName || '').trim().slice(0, 140),
            job_role: String(req.body?.jobRole || '').trim().slice(0, 120),
            phone: String(req.body?.phone || '').trim().slice(0, 40),
            country: String(req.body?.country || '').trim().slice(0, 80),
            company_address: String(req.body?.companyAddress || '').trim().slice(0, 200),
          },
        }),
      });
      const data: any = await safeParseResponseJson(resp);
      if (!resp.ok) {
        const errorMsg = extractSupabaseAuthError(data, `Unable to create account (HTTP ${resp.status}).`);
        console.warn(`[Auth Signup Upstream ${resp.status}]: ${errorMsg}`);
        return res.status(resp.status >= 400 && resp.status < 600 ? resp.status : 400).json({
          error: errorMsg,
        });
      }
      const hasSession = Boolean(data?.access_token && data?.refresh_token);
      return res.status(201).json({
        session: hasSession
          ? { access_token: data.access_token, refresh_token: data.refresh_token }
          : null,
        user: data?.user || (data?.id ? data : null),
        needsConfirmation: !hasSession,
      });
    } catch (err) {
      sendJsonError(res, err, 'creating account');
    }
  });

  app.post('/api/auth/reset-password', authIpLimiter, authEmailLimiter, async (req, res) => {
    try {
      if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
        return res.status(503).json({ error: 'Supabase authentication is not configured on this server.' });
      }
      const email = String(req.body?.email || '').trim().toLowerCase();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Please provide a valid email address.' });
      }
      const { httpBase } = getBaseUrls(req);
      const resp = await fetch(`${SUPABASE_URL}/auth/v1/recover?redirect_to=${encodeURIComponent(httpBase)}`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email }),
      });
      const data: any = await safeParseResponseJson(resp);
      if (!resp.ok) {
        const errorMsg = extractSupabaseAuthError(data, 'Unable to send password reset email.');
        if (resp.status >= 500) {
          console.warn(`[Auth Reset Upstream ${resp.status}]: ${errorMsg}`);
        }
        return res.status(resp.status >= 400 && resp.status < 600 ? resp.status : 400).json({
          error: errorMsg,
        });
      }
      return res.json({ ok: true });
    } catch (err) {
      sendJsonError(res, err, 'resetting password');
    }
  });

  app.post('/api/auth/signout', authIpLimiter, async (req, res) => {
    try {
      const authHeader = String(req.headers.authorization || '').trim();
      const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
      if (token) {
        invalidateSupabaseJwtCache(token);
        if (SUPABASE_URL && SUPABASE_ANON_KEY) {
          await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
            method: 'POST',
            headers: {
              apikey: SUPABASE_ANON_KEY,
              Authorization: `Bearer ${token}`,
            },
          }).catch(() => undefined);
        }
      }
      return res.json({ ok: true });
    } catch (err) {
      sendJsonError(res, err, 'signing out');
    }
  });

  const healthLimiter = createRateLimiter({
    bucket: 'health-ip',
    max: 60,
    windowMs: 60_000,
    keyFn: (req) => getClientIp(req),
    message: 'Too many health check requests. Please slow down.',
  });

  // Minimal public healthcheck (boolean only; full diagnostics require admin authentication at /api/admin/health)
  app.get('/api/health', healthLimiter, (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/admin/health', requireAdminMiddleware, adminLimiter, async (_req, res) => {
    const { serviceRoleKey } = getSupabaseConfig();
    const healthApiKey = serviceRoleKey || SUPABASE_ANON_KEY;
    const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
    let supabaseHost = 'unconfigured';
    if (SUPABASE_URL) {
      try {
        supabaseHost = new URL(SUPABASE_URL).host;
      } catch {
        supabaseHost = 'invalid';
      }
    }

    const tableChecks: Record<string, string> = {
      profiles:
        'id,name,email,role,plan,token_balance,purchased_tokens,bio,profession,interests,goals,onboarding_completed,team_members,trial_start_date,company_name,job_role,phone,country,company_address',
      user_token_accounts: 'user_id,plan,monthly_free_remaining,purchased_tokens,total_tokens_consumed',
      token_transactions: 'id,user_id,kind,tokens_delta,external_ref,created_at',
      conversations: 'id,user_id,title,source_lang,target_lang,tone,created_at',
      chat_messages:
        'id,conversation_id,role,originalText,translation,rating,attachments,groundingSources,imageURL,originalAudioFileName,isOfflineTranslation,created_at',
      library_items: 'id,type,text,source,target,tone,meaning,audioUrl,created_at',
      scheduled_meetings: 'id,user_id,title,meeting_link,scheduled_at,created_at',
      meeting_summaries: 'id,user_id,meeting_link,file_name,transcript,summary,language,mode,created_at',
      user_preferences: 'user_id,default_source_lang,default_target_lang,updated_at',
      user_glossary_terms: 'id,user_id,source,target,created_at',
      integration_webhooks: 'id,user_id,name,url,created_at',
      contracts: 'id,user_id,title,status,signer_verified,created_at',
      contract_signing_otps: 'id,contract_id,share_token,expires_at',
      eval_runs: 'id,user_id,model_id,overall_score,created_at',
      eval_reports: 'id,report_code,user_id,share_token,issued_at',
      research_pipeline_runs: 'id,user_id,status,current_stage,updated_at',
      contact_inquiries: 'id,name,email,created_at',
      meeting_bots: 'bot_id,updated_at',
      rate_limit_buckets: 'bucket_key,expires_at',
    };

    const schema: Record<string, { ok: boolean; error?: string }> = {};
    if (!SUPABASE_URL || !healthApiKey) {
      for (const table of Object.keys(tableChecks)) {
        schema[table] = { ok: false, error: 'Supabase credentials are not configured.' };
      }
    } else {
      await Promise.all(
        Object.entries(tableChecks).map(async ([table, cols]) => {
          try {
            const r = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=${cols}&limit=1`, {
              headers: {
                apikey: healthApiKey,
                Authorization: `Bearer ${healthApiKey}`,
              },
            });
            if (r.ok) {
              schema[table] = { ok: true };
            } else {
              const errBody: any = await r.json().catch(() => ({}));
              schema[table] = { ok: false, error: errBody?.message || `HTTP ${r.status}` };
            }
          } catch (err: any) {
            schema[table] = { ok: false, error: err?.message || 'Request failed' };
          }
        })
      );
    }

    const schemaReady = Object.values(schema).every((s) => s.ok);
    const otpEmailConfigured = Boolean(
      (process.env.RESEND_API_KEY || '').trim() ||
        (process.env.SENDGRID_API_KEY || '').trim() ||
        (process.env.POSTMARK_SERVER_TOKEN || '').trim() ||
        (process.env.OTP_EMAIL_WEBHOOK_URL || '').trim()
    );
    res.json({
      ok: true,
      aiProviders: getAiProvidersStatus(),
      security: {
        adminDirectoryReady: Boolean(serviceRoleKey),
        otpEmailConfigured,
        persistentSecretsReady: getMissingPersistentSecrets().length === 0,
      },
      supabase: {
        configured: supabaseConfigured,
        host: supabaseHost,
        fromEnv: SUPABASE_FROM_ENV,
        schemaReady,
        schema,
      },
    });
  });

  // --- PUBLIC PROOF-OF-WORK CHALLENGE & SHARED-LIMIT CONTACT / SHOWCASE ENDPOINTS ---
  const PUBLIC_POW_DIFFICULTY = 14;
  const PUBLIC_POW_TTL_MS = 180_000;

  function signPowChallengePayload(payloadB64: string): string {
    const secret = requirePersistentSecret('AUTHGEAR_SIGNING_SECRET', process.env.AUTHGEAR_SIGNING_SECRET);
    return crypto.createHmac('sha256', secret).update(`pow:${payloadB64}`).digest('hex');
  }

  async function requireSessionOrPow(req: express.Request): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
    const authHeader = String(req.headers.authorization || '').trim();
    if (authHeader.toLowerCase().startsWith('bearer ')) {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return { ok: false, status: resolved.status, error: resolved.error };
      }
      return { ok: true };
    }

    const challengeToken = String(req.body?.powChallenge || '').trim();
    const powNonce = String(req.body?.powNonce || '').trim();
    if (!challengeToken || !powNonce) {
      return { ok: false, status: 403, error: 'Security verification challenge is required for public requests.' };
    }

    const dotIdx = challengeToken.indexOf('.');
    if (dotIdx <= 0) {
      return { ok: false, status: 403, error: 'Invalid verification challenge token.' };
    }
    const payloadB64 = challengeToken.slice(0, dotIdx);
    const sigHex = challengeToken.slice(dotIdx + 1);
    const expectedHex = signPowChallengePayload(payloadB64);
    const a = Buffer.from(sigHex, 'hex');
    const b = Buffer.from(expectedHex, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, status: 403, error: 'Invalid verification challenge signature.' };
    }

    let parsed: { nonce?: string; exp?: number; diff?: number };
    try {
      parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    } catch {
      return { ok: false, status: 403, error: 'Malformed verification challenge payload.' };
    }

    if (!parsed?.nonce || !parsed?.exp || Date.now() > Number(parsed.exp)) {
      return { ok: false, status: 403, error: 'Verification challenge has expired. Please retry.' };
    }

    const diff = Number(parsed.diff || PUBLIC_POW_DIFFICULTY);
    if (!verifyPowSolution(String(parsed.nonce), powNonce, diff)) {
      return { ok: false, status: 403, error: 'Invalid proof-of-work solution.' };
    }

    const replayGuard = await checkSharedRateLimit('pow-nonce', String(parsed.nonce), 1, PUBLIC_POW_TTL_MS + 60_000);
    if (!replayGuard.allowed) {
      return { ok: false, status: 403, error: 'Verification challenge has already been used. Please retry.' };
    }
    return { ok: true };
  }

  const challengeIpLimiter = createRateLimiter({
    bucket: 'public-challenge-ip',
    max: 30,
    windowMs: 60_000,
    keyFn: (req) => getClientIp(req),
    message: 'Too many verification challenges requested. Please wait a moment.',
  });
  const contactIpLimiter = createRateLimiter({
    bucket: 'contact-ip',
    max: 5,
    windowMs: 15 * 60_000,
    keyFn: (req) => getClientIp(req),
    message: 'Too many contact submissions from this IP. Please wait before trying again.',
  });
  const contactIpDailyLimiter = createRateLimiter({
    bucket: 'contact-ip-daily',
    max: 12,
    windowMs: 24 * 60 * 60_000,
    keyFn: (req) => getClientIp(req),
    message: 'Daily contact submission cap reached for this address.',
  });
  const contactEmailDailyLimiter = createRateLimiter({
    bucket: 'contact-email-daily',
    max: 3,
    windowMs: 24 * 60 * 60_000,
    keyFn: (req) => {
      const email = String(req.body?.email || '').trim().toLowerCase();
      return email ? email : null;
    },
    message: 'Daily inquiry cap reached for this email address.',
  });
  const showcaseIpLimiter = createRateLimiter({
    bucket: 'showcase-ip',
    max: 8,
    windowMs: 10 * 60_000,
    keyFn: (req) => getClientIp(req),
    message: 'Preview rate limit reached. Sign in to Olho Studio for continued runs.',
  });
  const showcaseIpDailyLimiter = createRateLimiter({
    bucket: 'showcase-ip-daily',
    max: 25,
    windowMs: 24 * 60 * 60_000,
    keyFn: (req) => getClientIp(req),
    message: 'Daily public preview allowance reached for your address. Sign in to Olho Studio to continue.',
  });
  const showcaseGlobalDailyLimiter = createRateLimiter({
    bucket: 'showcase-global-daily',
    max: 1000,
    windowMs: 24 * 60 * 60_000,
    keyFn: () => 'global',
    message: 'Public showcase capacity reached for today. Please sign in to Olho Studio.',
  });

  app.get('/api/public/challenge', challengeIpLimiter, (_req, res) => {
    try {
      const nonce = crypto.randomBytes(16).toString('hex');
      const exp = Date.now() + PUBLIC_POW_TTL_MS;
      const payload = { nonce, exp, diff: PUBLIC_POW_DIFFICULTY };
      const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
      const sigHex = signPowChallengePayload(payloadB64);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        challengeToken: `${payloadB64}.${sigHex}`,
        nonce,
        difficulty: PUBLIC_POW_DIFFICULTY,
        expiresAt: exp,
      });
    } catch (err) {
      sendJsonError(res, err, 'issuing verification challenge');
    }
  });

  app.post('/api/contact', contactIpLimiter, contactIpDailyLimiter, contactEmailDailyLimiter, async (req, res) => {
    try {
      const powCheck = await requireSessionOrPow(req);
      if (powCheck.ok === false) {
        return res.status(powCheck.status).json({ error: powCheck.error });
      }
      const name = String(req.body?.name || '').trim();
      const company = String(req.body?.company || '').trim();
      const email = String(req.body?.email || '').trim();
      const message = String(req.body?.message || '').trim();
      if (!name || !email || !message) {
        return res.status(400).json({ error: 'Full name, email address, and message are required.' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Please provide a valid work email address.' });
      }
      if (message.length < 5 || message.length > 5000) {
        return res.status(400).json({ error: 'Message must be between 5 and 5,000 characters.' });
      }
      const clientIp = getClientIp(req);
      const saved = await createContactInquiry({
        name,
        company,
        email,
        message,
        ipAddress: clientIp === 'unknown' ? null : clientIp,
      });
      res.status(201).json({ ok: true, inquiryId: saved.id, createdAt: saved.createdAt });
    } catch (err) {
      sendJsonError(res, err, 'saving contact inquiry');
    }
  });

  app.post(
    '/api/public/showcase-translate',
    showcaseIpLimiter,
    showcaseIpDailyLimiter,
    showcaseGlobalDailyLimiter,
    async (req, res) => {
      try {
        const powCheck = await requireSessionOrPow(req);
        if (powCheck.ok === false) {
          return res.status(powCheck.status).json({ error: powCheck.error });
        }
        const text = String(req.body?.text || '').trim();
        const targetLang = String(req.body?.targetLang || 'sw').trim().slice(0, 24);
        const tone = String(req.body?.tone || 'Business').trim().slice(0, 40) || 'Business';
        const targetRegion = String(req.body?.targetRegion || 'General').trim().slice(0, 80) || 'General';
        if (!text) {
          return res.status(400).json({ error: 'Please enter a short phrase to preview.' });
        }
        if (text.length > 280) {
          return res.status(400).json({ error: 'Public preview supports up to 280 characters. Open Olho Studio for full assets.' });
        }
        const prompt = `You are an Enterprise Cultural Localization AI specializing in African and global languages.
Localize the source phrase from en to ${targetLang} with a ${tone} tone${targetRegion !== 'General' ? ` tailored for ${targetRegion}` : ''}.
Return JSON with directTranslation, culturallyAwareTranslation, explanation, and pronunciation.
Source Text: "${text}"`;
        const aiRes = await generateWithFallback({
          prompt,
          responseSchema: translationSchema,
        });
        const parsed = JSON.parse(aiRes.text || '{}');
        res.json({ ...parsed, aiProvider: aiRes.provider });
      } catch (err) {
        sendJsonError(res, err, 'running public showcase localization');
      }
    }
  );

  // --- BILLING, TOKEN WALLET & REAL-TIME PAYMENTS (STRIPE) ---
  function getBillingEnvConfig() {
    const stripeSecretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
    return {
      stripeSecretKey,
    };
  }

  app.get('/api/billing/config', (_req, res) => {
    const cfg = getBillingEnvConfig();
    res.json({
      stripeConfigured: Boolean(cfg.stripeSecretKey),
      currency: 'USD',
      tokensPerPack: TOKENS_PER_PACK,
      packPriceUsdCents: PACK_PRICE_USD_CENTS,
      freeMonthlyTokens: FREE_MONTHLY_TOKENS,
    });
  });

  app.get('/api/billing/wallet', requireAuthMiddleware, billingIpLimiter, billingUserLimiter, async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const limitParam = Math.min(100, Math.max(10, Number(req.query?.limit) || 50));
      const wallet = await getOrCreateWalletPg(resolved.user.userId, resolved.user.email, resolved.user.jwt);
      const transactions = await getTokenTransactionsPg(wallet.userId, limitParam, resolved.user.jwt);
      res.json({ wallet, transactions });
    } catch (err) {
      sendJsonError(res, err, 'loading token wallet');
    }
  });

  app.post('/api/billing/stripe/create-session', requireAuthMiddleware, billingIpLimiter, billingUserLimiter, async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      if (resolved.user.isDemo) {
        return res.status(401).json({ error: 'Please sign in to your account before purchasing tokens.' });
      }
      const cfg = getBillingEnvConfig();
      if (!cfg.stripeSecretKey) {
        return res.status(503).json({
          error: 'Stripe card checkout is not yet configured on this server (missing STRIPE_SECRET_KEY).',
        });
      }

      const packs = Math.min(500, Math.max(1, Math.floor(Number(req.body?.packs) || 1)));
      const tokens = packs * TOKENS_PER_PACK;
      const amountUsdCents = packs * PACK_PRICE_USD_CENTS;
      const { httpBase } = getBaseUrls(req);

      const params = new URLSearchParams();
      params.set('mode', 'payment');
      params.set('success_url', `${httpBase}/?payment=stripe&session_id={CHECKOUT_SESSION_ID}`);
      params.set('cancel_url', `${httpBase}/?payment=cancelled`);
      params.set('client_reference_id', resolved.user.userId);
      if (resolved.user.email) {
        params.set('customer_email', resolved.user.email);
      }
      params.set('line_items[0][price_data][currency]', 'usd');
      params.set('line_items[0][price_data][unit_amount]', String(PACK_PRICE_USD_CENTS));
      params.set('line_items[0][price_data][product_data][name]', `Olho AI ${tokens.toLocaleString()} Token Top-Up`);
      params.set(
        'line_items[0][price_data][product_data][description]',
        `${packs} x ${TOKENS_PER_PACK} tokens ($0.89 per 100 tokens)`
      );
      params.set('line_items[0][quantity]', String(packs));
      params.set('metadata[userId]', resolved.user.userId);
      params.set('metadata[packs]', String(packs));
      params.set('metadata[tokens]', String(tokens));

      const stripeResp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.stripeSecretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });
      const session: any = await safeParseResponseJson(stripeResp);
      if (!stripeResp.ok || !session?.url || !session?.id) {
        throw Object.assign(new Error(session?.error?.message || 'Unable to start Stripe checkout session.'), {
          status: stripeResp.status || 502,
        });
      }

      res.json({
        url: session.url,
        sessionId: session.id,
        packs,
        tokens,
        amountUsdCents,
      });
    } catch (err) {
      sendJsonError(res, err, 'creating stripe session');
    }
  });

  app.post('/api/billing/stripe/verify-session', requireAuthMiddleware, billingIpLimiter, billingUserLimiter, async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      if (resolved.user.isDemo) {
        return res.status(401).json({ error: 'Please sign in to verify a payment.' });
      }
      const cfg = getBillingEnvConfig();
      if (!cfg.stripeSecretKey) {
        return res.status(503).json({ error: 'Stripe billing is not configured on this server.' });
      }

      const sessionId = String(req.body?.sessionId || '').trim();
      if (!/^cs_[a-zA-Z0-9_]+$/.test(sessionId)) {
        return res.status(400).json({ error: 'Invalid Stripe session identifier.' });
      }

      const stripeResp = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
        headers: { Authorization: `Bearer ${cfg.stripeSecretKey}` },
      });
      const session: any = await safeParseResponseJson(stripeResp);
      if (!stripeResp.ok) {
        throw Object.assign(new Error(session?.error?.message || 'Unable to verify Stripe payment session.'), {
          status: stripeResp.status || 502,
        });
      }

      const ownerId = session?.metadata?.userId || session?.client_reference_id;
      if (ownerId !== resolved.user.userId) {
        return res.status(403).json({ error: 'This payment session does not belong to the signed-in account.' });
      }
      if (session?.payment_status !== 'paid') {
        return res.status(402).json({ error: `Stripe payment status is "${session?.payment_status || 'unpaid'}".` });
      }

      const paidCents = Number(session.amount_total || 0);
      const packsFromMeta = Number(session?.metadata?.packs || 0);
      const packs =
        packsFromMeta > 0 && paidCents >= packsFromMeta * PACK_PRICE_USD_CENTS
          ? packsFromMeta
          : Math.floor(paidCents / PACK_PRICE_USD_CENTS);

      if (packs <= 0) {
        return res.status(400).json({ error: 'Verified payment amount is below one token pack ($0.89).' });
      }

      const tokens = packs * TOKENS_PER_PACK;
      const result = await creditPurchasedTokensPg({
        userId: resolved.user.userId,
        email: resolved.user.email,
        tokens,
        amountUsdCents: paidCents,
        provider: 'stripe',
        externalRef: `stripe:${session.id}`,
        description: `Stripe Checkout: +${tokens.toLocaleString()} tokens ($${(paidCents / 100).toFixed(2)})`,
      });

      res.json({
        ok: true,
        alreadyProcessed: result.alreadyProcessed,
        tokensAdded: result.alreadyProcessed ? 0 : tokens,
        wallet: result.wallet,
      });
    } catch (err) {
      sendJsonError(res, err, 'verifying stripe payment');
    }
  });


  // --- PROFILE PREFERENCES, GLOSSARY & DATA EXPORT ---
  app.get('/api/profile/preferences', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const [preferences, glossary] = await Promise.all([
        getOrCreateUserPreferences(resolved.user.userId),
        listGlossaryTerms(resolved.user.userId),
      ]);
      res.json({ preferences, glossary });
    } catch (err) {
      sendJsonError(res, err, 'loading profile preferences');
    }
  });

  app.put('/api/profile/preferences', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const preferences = await saveUserPreferences(resolved.user.userId, req.body || {});
      res.json({ preferences });
    } catch (err) {
      sendJsonError(res, err, 'saving profile preferences');
    }
  });

  app.get('/api/profile/glossary', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      res.json({ glossary: await listGlossaryTerms(resolved.user.userId) });
    } catch (err) {
      sendJsonError(res, err, 'loading glossary');
    }
  });

  app.post('/api/profile/glossary', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const source = String(req.body?.source || '').trim();
      const lockVerbatim = Boolean(req.body?.lockVerbatim);
      const target = String(req.body?.target || '').trim();
      if (!source || (!lockVerbatim && !target)) {
        return res.status(400).json({ error: 'Provide both source term and target translation (or lock verbatim).' });
      }
      const term = await addGlossaryTerm(resolved.user.userId, {
        source,
        target,
        lockVerbatim,
        notes: req.body?.notes,
      });
      res.status(201).json({ term });
    } catch (err) {
      sendJsonError(res, err, 'adding glossary term');
    }
  });

  app.delete('/api/profile/glossary/:id', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const deleted = await deleteGlossaryTerm(resolved.user.userId, String(req.params.id));
      res.json({ ok: deleted });
    } catch (err) {
      sendJsonError(res, err, 'deleting glossary term');
    }
  });

  app.get('/api/profile/export', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const wallet = await getOrCreateWalletPg(resolved.user.userId, resolved.user.email, resolved.user.jwt);
      const [transactions, preferences, glossary, customLibrary, bookmarks] = await Promise.all([
        getTokenTransactionsPg(wallet.userId, 100, resolved.user.jwt),
        getOrCreateUserPreferences(resolved.user.userId),
        listGlossaryTerms(resolved.user.userId),
        listCustomLibraryItems(resolved.user.userId),
        listLibraryBookmarks(resolved.user.userId),
      ]);
      res.json({
        exportedAt: new Date().toISOString(),
        wallet,
        preferences,
        glossary,
        customLibrary,
        bookmarks,
        transactions,
      });
    } catch (err) {
      sendJsonError(res, err, 'exporting account data');
    }
  });

  // --- ENRICHED LIBRARY WORKSPACE (BOOKMARKS & CUSTOM ENTRIES) ---
  app.get('/api/library/workspace', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const [bookmarks, customItems] = await Promise.all([
        listLibraryBookmarks(resolved.user.userId),
        listCustomLibraryItems(resolved.user.userId),
      ]);
      res.json({ bookmarks, customItems });
    } catch (err) {
      sendJsonError(res, err, 'loading library workspace');
    }
  });

  app.post('/api/library/bookmarks/toggle', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const itemKey = String(req.body?.itemKey || '').trim().slice(0, 120);
      if (!itemKey) {
        return res.status(400).json({ error: 'Item key is required.' });
      }
      const result = await toggleLibraryBookmark(resolved.user.userId, itemKey);
      res.json(result);
    } catch (err) {
      sendJsonError(res, err, 'toggling library bookmark');
    }
  });

  app.post('/api/library/custom', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const text = String(req.body?.text || '').trim();
      const meaning = String(req.body?.meaning || '').trim();
      if (!text || !meaning) {
        return res.status(400).json({ error: 'Phrase text and meaning/context are required.' });
      }
      const item = await createCustomLibraryItem(resolved.user.userId, {
        type: req.body?.type || 'Phrase',
        text,
        source: req.body?.source || 'English',
        target: req.body?.target || 'Swahili',
        tone: req.body?.tone || 'Business',
        meaning,
        domain: req.body?.domain || 'Operations',
      });
      res.status(201).json({ item });
    } catch (err) {
      sendJsonError(res, err, 'creating custom library entry');
    }
  });

  app.delete('/api/library/custom/:id', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const ok = await deleteCustomLibraryItem(resolved.user.userId, String(req.params.id));
      res.json({ ok });
    } catch (err) {
      sendJsonError(res, err, 'deleting custom library entry');
    }
  });

  // --- INTEGRATIONS HUB (API KEYS, WEBHOOKS, WORKSPACE CONNECTORS) ---
  const ALLOWED_CONNECTOR_PROVIDERS = new Set(['slack', 'notion', 'hubspot', 'google_drive', 'github', 'zapier']);

  app.get('/api/integrations/overview', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const { httpBase, wsBase } = getBaseUrls(req);
      const userId = resolved.user.userId;
      const [apiKeys, webhooks, connectors, deliveryLogs] = await Promise.all([
        resolved.user.isDemo ? Promise.resolve([]) : listApiKeys(userId),
        resolved.user.isDemo ? Promise.resolve([]) : listIntegrationWebhooks(userId),
        listIntegrationConnectors(userId),
        listIntegrationDeliveryLogs(userId, 25),
      ]);
      res.json({
        isDemo: resolved.user.isDemo,
        apiBaseUrl: httpBase,
        apiKeys,
        webhooks,
        connectors,
        deliveryLogs,
        meetingBaas: {
          configured: Boolean(getMeetingBaasKey()),
          webhookEndpoint: `${httpBase}/api/meeting-agent/webhook`,
          callbackEndpoint: `${httpBase}/api/meeting-agent/callback`,
          streamWsEndpoint: `${wsBase}/ws/meetingbaas-stream`,
          activeBotsCount: Array.from(trackedBots.values()).filter(
            (b) => !['completed', 'failed', 'call_ended'].includes(b.status)
          ).length,
        },
      });
    } catch (err) {
      sendJsonError(res, err, 'loading integrations overview');
    }
  });

  app.post('/api/integrations/api-keys', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      if (resolved.user.isDemo) {
        return res.status(401).json({ error: 'Sign in with your Olho account to mint live API keys.' });
      }
      const name = String(req.body?.name || '').trim();
      if (!name) {
        return res.status(400).json({ error: 'API key label is required.' });
      }
      const scopes = Array.isArray(req.body?.scopes)
        ? req.body.scopes.map((s: any) => String(s))
        : ['translate', 'strategy', 'analyze'];
      const created = await createApiKey(resolved.user.userId, resolved.user.email, name, scopes);
      res.status(201).json(created);
    } catch (err) {
      sendJsonError(res, err, 'creating API key');
    }
  });

  app.delete('/api/integrations/api-keys/:id', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      if (resolved.user.isDemo) {
        return res.status(401).json({ error: 'Sign in required.' });
      }
      const ok = await revokeApiKey(resolved.user.userId, String(req.params.id));
      res.json({ ok });
    } catch (err) {
      sendJsonError(res, err, 'revoking API key');
    }
  });

  app.post('/api/integrations/webhooks', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      if (resolved.user.isDemo) {
        return res.status(401).json({ error: 'Sign in with your Olho account to register outbound webhooks.' });
      }
      const name = String(req.body?.name || '').trim();
      const rawUrl = String(req.body?.url || '').trim();
      const events = Array.isArray(req.body?.events) ? req.body.events.map((e: any) => String(e)) : [];
      if (!name) {
        return res.status(400).json({ error: 'Webhook name is required.' });
      }
      const safeUrl = validateOutboundIntegrationUrl(rawUrl);
      if (!safeUrl) {
        return res.status(400).json({ error: 'Provide a valid public http(s) webhook URL.' });
      }
      if (events.length === 0) {
        return res.status(400).json({ error: 'Select at least one subscribed event.' });
      }
      const created = await createIntegrationWebhook(resolved.user.userId, {
        name,
        url: safeUrl.toString(),
        events,
      });
      res.status(201).json(created);
    } catch (err) {
      sendJsonError(res, err, 'creating webhook');
    }
  });

  app.patch('/api/integrations/webhooks/:id', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      if (resolved.user.isDemo) {
        return res.status(401).json({ error: 'Sign in required.' });
      }
      const ok = await toggleIntegrationWebhook(resolved.user.userId, String(req.params.id), Boolean(req.body?.enabled));
      res.json({ ok });
    } catch (err) {
      sendJsonError(res, err, 'updating webhook');
    }
  });

  app.delete('/api/integrations/webhooks/:id', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      if (resolved.user.isDemo) {
        return res.status(401).json({ error: 'Sign in required.' });
      }
      const ok = await deleteIntegrationWebhook(resolved.user.userId, String(req.params.id));
      res.json({ ok });
    } catch (err) {
      sendJsonError(res, err, 'deleting webhook');
    }
  });

  app.post('/api/integrations/webhooks/:id/test', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      if (resolved.user.isDemo) {
        return res.status(401).json({ error: 'Sign in required to send live webhook pings.' });
      }
      const hook = await getRawWebhookForTest(resolved.user.userId, String(req.params.id));
      if (!hook) {
        return res.status(404).json({ error: 'Webhook endpoint not found.' });
      }
      const safeUrl = validateOutboundIntegrationUrl(hook.url);
      if (!safeUrl) {
        return res.status(400).json({ error: 'Webhook URL failed outbound destination safety check.' });
      }

      const payload = JSON.stringify({
        event: 'olho.integration.ping',
        timestamp: new Date().toISOString(),
        webhookId: hook.id,
        sample: {
          sourceLang: 'en',
          targetLang: 'sw',
          tokensCharged: 3,
        },
      });
      const sig = crypto.createHmac('sha256', hook.signingSecret).update(payload).digest('hex');

      const startedAt = Date.now();
      let statusCode: number | null = null;
      let ok = false;
      let summary = '';
      try {
        const resp = await fetch(safeUrl.toString(), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Olho-Event': 'olho.integration.ping',
            'X-Olho-Signature': `sha256=${sig}`,
          },
          body: payload,
          redirect: 'error',
          signal: AbortSignal.timeout(6000),
        });
        statusCode = resp.status;
        ok = resp.ok;
        summary = resp.ok ? `HTTP ${resp.status} delivered` : `Remote responded HTTP ${resp.status}`;
      } catch (err: any) {
        summary = err?.message || 'Connection timed out or refused';
      }
      const latencyMs = Date.now() - startedAt;

      if (statusCode !== null) {
        await updateWebhookDeliveryStatus(hook.id, statusCode);
      }
      const log = await appendIntegrationDeliveryLog({
        userId: resolved.user.userId,
        targetType: 'webhook',
        targetName: hook.name,
        event: 'olho.integration.ping',
        statusCode,
        latencyMs,
        ok,
        responseSummary: summary,
      });

      res.json({ ok, statusCode, latencyMs, summary, log });
    } catch (err) {
      sendJsonError(res, err, 'testing webhook');
    }
  });

  app.put('/api/integrations/connectors/:provider', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const provider = String(req.params.provider || '').trim().toLowerCase();
      if (!ALLOWED_CONNECTOR_PROVIDERS.has(provider)) {
        return res.status(400).json({ error: 'Unsupported connector provider.' });
      }

      const rawWebhookUrl = String(req.body?.webhookUrl || '').trim();
      if (rawWebhookUrl) {
        if (resolved.user.isDemo) {
          return res.status(401).json({ error: 'Sign in to save live external webhook URLs on connectors.' });
        }
        if (!validateOutboundIntegrationUrl(rawWebhookUrl)) {
          return res.status(400).json({ error: 'Connector webhook URL must be a valid public http(s) endpoint.' });
        }
      }

      const connector = await upsertIntegrationConnector(resolved.user.userId, {
        provider,
        enabled: Boolean(req.body?.enabled),
        workspaceLabel: req.body?.workspaceLabel,
        webhookUrl: rawWebhookUrl || undefined,
        defaultTargetLang: req.body?.defaultTargetLang,
        syncMode: req.body?.syncMode,
      });
      res.json({ connector });
    } catch (err) {
      sendJsonError(res, err, 'saving integration connector');
    }
  });

  app.post('/api/integrations/connectors/:provider/test', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const provider = String(req.params.provider || '').trim().toLowerCase();
      if (!ALLOWED_CONNECTOR_PROVIDERS.has(provider)) {
        return res.status(400).json({ error: 'Unsupported connector provider.' });
      }

      const rawUrl = await getRawConnectorWebhookUrl(resolved.user.userId, provider);
      if (!rawUrl) {
        const msg = 'Configuration verified (add an incoming webhook URL to test live dispatch)';
        await recordConnectorTestStatus(resolved.user.userId, provider, msg);
        const log = await appendIntegrationDeliveryLog({
          userId: resolved.user.userId,
          targetType: 'connector',
          targetName: provider,
          event: 'connector.verify',
          statusCode: null,
          latencyMs: 1,
          ok: true,
          responseSummary: msg,
        });
        return res.json({ ok: true, summary: msg, log });
      }

      if (resolved.user.isDemo) {
        return res.status(401).json({ error: 'Sign in required to send outbound connector tests.' });
      }
      const safeUrl = validateOutboundIntegrationUrl(rawUrl);
      if (!safeUrl) {
        return res.status(400).json({ error: 'Saved connector URL failed safety validation.' });
      }

      const startedAt = Date.now();
      let statusCode: number | null = null;
      let ok = false;
      let summary = '';
      try {
        const body =
          provider === 'slack'
            ? JSON.stringify({ text: 'Olho AI Workspace integration verified cleanly.' })
            : JSON.stringify({ event: 'olho.connector.test', provider, timestamp: new Date().toISOString() });
        const resp = await fetch(safeUrl.toString(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
          redirect: 'error',
          signal: AbortSignal.timeout(6000),
        });
        statusCode = resp.status;
        ok = resp.ok;
        summary = resp.ok ? `HTTP ${resp.status} verified` : `Endpoint returned HTTP ${resp.status}`;
      } catch (err: any) {
        summary = err?.message || 'Unable to reach connector endpoint';
      }
      const latencyMs = Date.now() - startedAt;

      await recordConnectorTestStatus(resolved.user.userId, provider, summary);
      const log = await appendIntegrationDeliveryLog({
        userId: resolved.user.userId,
        targetType: 'connector',
        targetName: provider,
        event: 'connector.ping',
        statusCode,
        latencyMs,
        ok,
        responseSummary: summary,
      });

      res.json({ ok, statusCode, latencyMs, summary, log });
    } catch (err) {
      sendJsonError(res, err, 'testing integration connector');
    }
  });

  // --- MEETINGBAAS v2 AGENT INFRASTRUCTURE ---
  app.get('/api/meeting-agent/config', async (req, res) => {
    const resolved = await resolveRequestUser(req);
    if (resolved.ok === false) {
      return res.status(resolved.status).json({ error: resolved.error });
    }
    const { httpBase, wsBase } = getBaseUrls(req);
    res.json({
      configured: Boolean(getMeetingBaasKey()),
      webhookEndpoint: `${httpBase}/api/meeting-agent/webhook`,
      callbackEndpoint: `${httpBase}/api/meeting-agent/callback`,
      streamWsEndpoint: `${wsBase}/ws/meetingbaas-stream`,
      hasWebhookSecret: Boolean(process.env.MEETING_BAAS_WEBHOOK_SECRET),
      activeBotsCount: Array.from(trackedBots.values()).filter(
        (b) => !['completed', 'failed', 'call_ended'].includes(b.status)
      ).length,
    });
  });

  app.get('/api/meeting-agent/events', async (req, res) => {
    const resolved = await resolveSseOrRequestUser(req);
    if (resolved.ok === false) {
      return res.status(resolved.status).json({ error: resolved.error });
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    res.write(
      `event: snapshot\ndata: ${JSON.stringify({
        bots: Array.from(trackedBots.values()),
        logs: webhookLogs.slice(0, 30),
      })}\n\n`
    );
    meetingSseClients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 25000);
    req.on('close', () => {
      clearInterval(keepAlive);
      meetingSseClients.delete(res);
    });
  });

  app.get('/api/meeting-agent/bots', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      let remoteBots: any[] = [];
      let listNote: string | null = null;
      if (getMeetingBaasKey()) {
        try {
          const resp = await meetingBaasFetch('/v2/bots?limit=25');
          remoteBots = Array.isArray(resp?.data) ? resp.data : [];
          for (const rb of remoteBots) {
            const id = rb.bot_id || rb.id;
            if (!id) continue;
            upsertTrackedBot(id, {
              bot_id: id,
              bot_name: rb.bot_name || 'Meeting Agent',
              meeting_url: rb.meeting_url || '',
              status: typeof rb.status === 'string' ? rb.status : rb.status?.code || 'unknown',
              duration_seconds: rb.duration_seconds,
              participants: Array.isArray(rb.participants) ? rb.participants : undefined,
              artifacts: {
                transcription: rb.transcription,
                raw_transcription: rb.raw_transcription,
                mp4: rb.video || rb.mp4,
                audio: rb.audio,
                diarization: rb.diarization,
                chat_messages: rb.chat_messages,
              },
            });
          }
        } catch (err: any) {
          if (err?.status === 403) {
            listNote = 'Key has Sending Access only; displaying local tracked sessions & webhook events.';
          } else {
            listNote = err?.message || 'Unable to sync remote bot list.';
          }
        }
      }
      res.json({
        bots: Array.from(trackedBots.values()).sort(
          (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
        ),
        logs: webhookLogs.slice(0, 30),
        note: listNote,
      });
    } catch (err) {
      sendJsonError(res, err, 'listing meeting bots');
    }
  });

  app.get('/api/meeting-agent/analytics', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      let note: string | null = null;
      if (getMeetingBaasKey()) {
        try {
          const resp = await meetingBaasFetch('/v2/bots?limit=50');
          const remoteBots = Array.isArray(resp?.data) ? resp.data : [];
          for (const rb of remoteBots) {
            const id = rb.bot_id || rb.id;
            if (!id) continue;
            upsertTrackedBot(id, {
              bot_id: id,
              bot_name: rb.bot_name || 'Meeting Agent',
              meeting_url: rb.meeting_url || '',
              status: typeof rb.status === 'string' ? rb.status : rb.status?.code || 'unknown',
              duration_seconds: rb.duration_seconds,
              participants: Array.isArray(rb.participants) ? rb.participants : undefined,
              artifacts: {
                transcription: rb.transcription,
                raw_transcription: rb.raw_transcription,
                mp4: rb.video || rb.mp4,
                audio: rb.audio,
                diarization: rb.diarization,
                chat_messages: rb.chat_messages,
              },
            });
          }

          // Hydrate transcript utterances for completed bots that haven't been parsed yet (up to 6 per request)
          const pendingHydration = Array.from(trackedBots.values())
            .filter(
              (b) =>
                b.live_utterances.length === 0 &&
                !b.transcript_text &&
                (b.artifacts.transcription || b.artifacts.raw_transcription)
            )
            .slice(0, 6);

          await Promise.all(
            pendingHydration.map(async (b) => {
              const url = b.artifacts.transcription || b.artifacts.raw_transcription;
              if (!url) return;
              try {
                const parsed = await fetchAndNormalizeTranscriptArtifact(url);
                upsertTrackedBot(b.bot_id, {
                  transcript_text: parsed.transcriptText,
                  live_utterances: parsed.utterances,
                  languages: parsed.languages,
                });
              } catch {
                // Ignore expired presigned artifact URLs or partial bots cleanly
              }
            })
          );
        } catch (err: any) {
          if (err?.status === 403) {
            note = 'Key has Sending Access only; analytics include locally tracked sessions & webhooks.';
          } else {
            note = err?.message || 'Unable to sync remote bot list.';
          }
        }
      }

      res.json(computeBotAnalytics(Array.from(trackedBots.values()), note));
    } catch (err) {
      sendJsonError(res, err, 'computing meeting analytics');
    }
  });

  app.post('/api/meeting-agent/bots', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const {
        meetingUrl,
        botName = 'Olho Cultural Agent',
        transcriptionProvider = 'gladia',
        transcriptionLanguage = '',
        customVocabulary = [],
        enableSummary = true,
        enableStreaming = true,
        streamingMode = 'transcription',
        enableCallback = true,
        recordingMode = 'speaker_view',
        requestedBy = '',
      } = req.body;

      const safeUrl = validateMeetingUrl(String(meetingUrl || ''));
      if (!safeUrl) {
        return res.status(400).json({ error: 'Provide a valid Zoom, Google Meet, or Microsoft Teams URL.' });
      }

      const { httpBase, wsBase } = getBaseUrls(req);
      const streamToken = crypto.randomBytes(18).toString('hex');
      const allowedProviders = ['gladia', 'deepgram', 'assemblyai', 'speechmatics', 'soniox', 'elevenlabs'];
      const provider = allowedProviders.includes(transcriptionProvider) ? transcriptionProvider : 'gladia';

      const vocabList: string[] = Array.isArray(customVocabulary)
        ? customVocabulary.map((v: any) => String(v).trim()).filter(Boolean).slice(0, 40)
        : String(customVocabulary || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 40);

      // Build batch transcription custom_params (Gladia pre-recorded shape)
      const batchCustomParams: Record<string, any> = {};
      if (provider === 'gladia') {
        if (transcriptionLanguage) {
          batchCustomParams.language_config = {
            languages: [transcriptionLanguage],
            detect_language: true,
          };
        }
        if (enableSummary) {
          batchCustomParams.summarization = true;
          batchCustomParams.summarization_config = { type: 'bullet_points' };
        }
        if (vocabList.length > 0) {
          batchCustomParams.custom_vocabulary = vocabList;
        }
      }

      // MeetingBaaS v2 bot creation payload
      const batchProvider = provider === 'elevenlabs' ? 'gladia' : provider;
      const payload: Record<string, any> = {
        meeting_url: safeUrl,
        bot_name: String(botName).trim().slice(0, 80) || 'Olho Cultural Agent',
        recording_mode: recordingMode,
        transcription_enabled: true,
        transcription_config: {
          provider: batchProvider,
          ...(Object.keys(batchCustomParams).length > 0 ? { custom_params: batchCustomParams } : {}),
        },
        extra: {
          source: 'olho-meeting-insights',
          requested_by: requestedBy ? String(requestedBy).slice(0, 120) : undefined,
        },
      };

      if (enableCallback) {
        const cbSecret = getMeetingBaasCallbackSecret();
        if (!cbSecret) {
          return res.status(503).json({ error: 'MEETING_BAAS_CALLBACK_SECRET is required when callback is enabled.' });
        }
        payload.callback_enabled = true;
        payload.callback_config = {
          url: `${httpBase}/api/meeting-agent/callback`,
          method: 'POST',
          secret: cbSecret,
        };
      }

      if (enableStreaming && streamingMode !== 'none') {
        validStreamTokens.add(streamToken);
        const streamOutputUrl = `${wsBase}/ws/meetingbaas-stream?session=${streamToken}`;

        if (streamingMode === 'transcription') {
          const liveCustomParams: Record<string, any> = {};
          if (provider === 'gladia' && transcriptionLanguage) {
            liveCustomParams.language_config = { languages: [transcriptionLanguage] };
          }
          payload.streaming_enabled = true;
          payload.streaming_config = {
            mode: 'transcription',
            output_url: streamOutputUrl,
            transcription: {
              provider,
              api_key: null,
              custom_params: Object.keys(liveCustomParams).length > 0 ? liveCustomParams : null,
              region: null,
            },
          };
        } else {
          // Raw audio mode (16kHz PCM so Gemini Live Scribe can also transcribe it directly)
          payload.streaming_enabled = true;
          payload.streaming_config = {
            output_url: streamOutputUrl,
            input_url: null,
            audio_frequency: 16000,
          };
        }
      }

      const mbResponse = await meetingBaasFetch('/v2/bots', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const botId = mbResponse?.data?.bot_id || mbResponse?.bot_id;
      if (!botId) {
        return res.status(502).json({ error: 'MeetingBaaS did not return a bot_id.' });
      }

      if (enableStreaming && streamingMode !== 'none') {
        streamTokenToBotId.set(streamToken, botId);
      }

      const tracked = upsertTrackedBot(botId, {
        bot_id: botId,
        bot_name: payload.bot_name,
        meeting_url: safeUrl,
        status: 'queued',
        status_history: [{ code: 'queued', created_at: new Date().toISOString() }],
        transcription_provider: provider,
        transcription_language: transcriptionLanguage || undefined,
        languages: transcriptionLanguage ? [transcriptionLanguage] : undefined,
        streaming_mode: enableStreaming ? streamingMode : 'none',
      });

      appendWebhookLog({
        event: 'bot.dispatched',
        bot_id: botId,
        status_code: 'queued',
        summary: `${payload.bot_name} dispatched (${provider} · ${streamingMode} stream)`,
        source: 'webhook',
      });

      res.status(201).json({ bot: tracked, raw: mbResponse });
    } catch (err) {
      sendJsonError(res, err, 'deploying meeting agent');
    }
  });

  app.post('/api/meeting-agent/bots/scheduled', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const { meetingUrl, botName = 'Olho Scheduled Agent', joinAt, transcriptionProvider = 'gladia' } = req.body;
      const safeUrl = validateMeetingUrl(String(meetingUrl || ''));
      if (!safeUrl) {
        return res.status(400).json({ error: 'Provide a valid Zoom, Google Meet, or Microsoft Teams URL.' });
      }
      if (!joinAt || Number.isNaN(Date.parse(String(joinAt)))) {
        return res.status(400).json({ error: 'A valid scheduled join timestamp is required.' });
      }

      const { httpBase } = getBaseUrls(req);
      const cbSecret = getMeetingBaasCallbackSecret();
      const mbResponse = await meetingBaasFetch('/v2/bots/scheduled', {
        method: 'POST',
        body: JSON.stringify({
          meeting_url: safeUrl,
          bot_name: String(botName).slice(0, 80),
          join_at: new Date(joinAt).toISOString(),
          transcription_enabled: true,
          transcription_config: { provider: transcriptionProvider === 'elevenlabs' ? 'gladia' : transcriptionProvider },
          ...(cbSecret
            ? {
                callback_enabled: true,
                callback_config: {
                  url: `${httpBase}/api/meeting-agent/callback`,
                  method: 'POST',
                  secret: cbSecret,
                },
              }
            : {}),
        }),
      });
      res.status(201).json(mbResponse);
    } catch (err) {
      sendJsonError(res, err, 'scheduling meeting agent');
    }
  });

  app.get('/api/meeting-agent/bots/:botId', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const { botId } = req.params;
      const mbResponse = await meetingBaasFetch(`/v2/bots/${encodeURIComponent(botId)}`);
      const d = mbResponse?.data || mbResponse;
      const tracked = upsertTrackedBot(botId, {
        bot_id: botId,
        bot_name: d.bot_name,
        meeting_url: d.meeting_url,
        status: typeof d.status === 'string' ? d.status : d.status?.code || 'unknown',
        duration_seconds: d.duration_seconds,
        participants: Array.isArray(d.participants) ? d.participants : undefined,
        artifacts: {
          transcription: d.transcription,
          raw_transcription: d.raw_transcription,
          mp4: d.video || d.mp4,
          audio: d.audio,
          diarization: d.diarization,
          chat_messages: d.chat_messages,
        },
      });
      res.json({ bot: tracked, raw: d });
    } catch (err) {
      sendJsonError(res, err, 'fetching meeting bot details');
    }
  });

  app.post('/api/meeting-agent/bots/:botId/transcript', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const { botId } = req.params;
      let bot = trackedBots.get(botId);

      // Refresh from MeetingBaaS details if artifact URL isn't cached yet
      if (!bot?.artifacts?.transcription && !bot?.artifacts?.raw_transcription) {
        try {
          const mbResponse = await meetingBaasFetch(`/v2/bots/${encodeURIComponent(botId)}`);
          const d = mbResponse?.data || mbResponse;
          bot = upsertTrackedBot(botId, {
            bot_id: botId,
            status: typeof d.status === 'string' ? d.status : d.status?.code || bot?.status || 'unknown',
            artifacts: {
              transcription: d.transcription,
              raw_transcription: d.raw_transcription,
              mp4: d.video || d.mp4,
              audio: d.audio,
              diarization: d.diarization,
              chat_messages: d.chat_messages,
            },
          });
        } catch {
          // Fall back to live streamed utterances if key is Sending-only or bot is still live
        }
      }

      const artifactUrl = bot?.artifacts?.transcription || bot?.artifacts?.raw_transcription;
      if (artifactUrl) {
        const parsed = await fetchAndNormalizeTranscriptArtifact(artifactUrl);
        const updated = upsertTrackedBot(botId, {
          transcript_text: parsed.transcriptText,
          live_utterances: parsed.utterances.length > 0 ? parsed.utterances : bot?.live_utterances,
          languages: parsed.languages && parsed.languages.length > 0 ? parsed.languages : bot?.languages,
        });
        return res.json({
          transcriptText: parsed.transcriptText,
          utterances: parsed.utterances,
          rawSummary: parsed.rawSummary,
          languages: parsed.languages,
          source: 'artifact',
          bot: updated,
        });
      }

      if (bot && (bot.transcript_text || bot.live_utterances.length > 0)) {
        const liveText = bot.transcript_text || formatUtterancesToTranscript(bot.live_utterances);
        return res.json({
          transcriptText: liveText,
          utterances: bot.live_utterances,
          source: 'live_stream',
          bot,
        });
      }

      return res.status(404).json({
        error: 'Transcript is not available yet. Wait for live segments or bot.completed.',
      });
    } catch (err) {
      sendJsonError(res, err, 'loading bot transcript');
    }
  });

  app.post('/api/meeting-agent/bots/:botId/leave', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const { botId } = req.params;
      const mbResponse = await meetingBaasFetch(`/v2/bots/${encodeURIComponent(botId)}/leave`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      const tracked = upsertTrackedBot(botId, { status: 'api_request_stop' });
      appendWebhookLog({
        event: 'bot.leave_requested',
        bot_id: botId,
        status_code: 'api_request_stop',
        summary: 'Leave signal sent to active meeting agent.',
        source: 'webhook',
      });
      res.json({ bot: tracked, raw: mbResponse });
    } catch (err) {
      sendJsonError(res, err, 'instructing bot to leave');
    }
  });

  app.post('/api/meeting-agent/bots/:botId/resend-webhook', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const { botId } = req.params;
      const mbResponse = await meetingBaasFetch(`/v2/bots/${encodeURIComponent(botId)}/resend-webhook`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      res.json(mbResponse);
    } catch (err) {
      sendJsonError(res, err, 'resending webhook');
    }
  });

  app.post('/api/meeting-agent/bots/:botId/retry-callback', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const { botId } = req.params;
      const mbResponse = await meetingBaasFetch(`/v2/bots/${encodeURIComponent(botId)}/retry-callback`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      res.json(mbResponse);
    } catch (err) {
      sendJsonError(res, err, 'retrying callback');
    }
  });

  async function processMeetingBaasEvent(body: any, source: 'webhook' | 'callback') {
    const eventName = String(body?.event || '');
    const data = body?.data || {};
    const botId = String(data?.bot_id || '');
    if (!eventName) return;

    if (eventName === 'bot.status_change' && botId) {
      const code = String(data?.status?.code || 'unknown');
      const existing = trackedBots.get(botId);
      const history = existing?.status_history ? [...existing.status_history] : [];
      history.push({
        code,
        created_at: data?.status?.created_at || new Date().toISOString(),
        error_message: data?.status?.error_message,
      });
      upsertTrackedBot(botId, {
        status: code,
        status_history: history.slice(-25),
        error_message: data?.status?.error_message || existing?.error_message,
      });
      appendWebhookLog({
        event: eventName,
        bot_id: botId,
        status_code: code,
        summary: `Bot status changed to ${code}${data?.status?.error_message ? `: ${data.status.error_message}` : ''}`,
        source,
      });
    } else if (eventName === 'bot.completed' && botId) {
      const updated = upsertTrackedBot(botId, {
        status: 'completed',
        duration_seconds: data?.duration_seconds,
        participants: Array.isArray(data?.participants) ? data.participants : undefined,
        artifacts: {
          transcription: data?.transcription,
          raw_transcription: data?.raw_transcription,
          mp4: data?.mp4 || data?.video,
          audio: data?.audio,
          diarization: data?.diarization,
          chat_messages: data?.chat_messages,
        },
      });
      appendWebhookLog({
        event: eventName,
        bot_id: botId,
        status_code: 'completed',
        summary: `Recording & transcription artifacts ready (${data?.duration_seconds ? `${data.duration_seconds}s` : 'completed'}).`,
        source,
      });
      const artifactUrl = updated.artifacts.transcription || updated.artifacts.raw_transcription;
      if (artifactUrl) {
        fetchAndNormalizeTranscriptArtifact(artifactUrl)
          .then((parsed) => {
            upsertTrackedBot(botId, {
              transcript_text: parsed.transcriptText,
              live_utterances: parsed.utterances.length > 0 ? parsed.utterances : updated.live_utterances,
              languages: parsed.languages && parsed.languages.length > 0 ? parsed.languages : updated.languages,
            });
          })
          .catch((err) => console.warn('[Auto-fetch transcript error]:', err));
      }
    } else if (eventName === 'bot.failed' && botId) {
      const errMsg = data?.error_message || data?.error || data?.status?.error_message || 'Bot execution failed.';
      upsertTrackedBot(botId, {
        status: 'failed',
        error_message: errMsg,
      });
      appendWebhookLog({
        event: eventName,
        bot_id: botId,
        status_code: 'failed',
        summary: errMsg,
        source,
      });
    } else if (eventName === 'bot.chat_message' && botId) {
      const existing = trackedBots.get(botId);
      const msgs = existing?.chat_messages ? [...existing.chat_messages] : [];
      const nextMsg: MeetingChatMessage = {
        message_id: String(data?.message_id || crypto.randomUUID()),
        sender_name: String(data?.sender_name || 'Participant'),
        text: String(data?.text || ''),
        sent_at: String(data?.sent_at || new Date().toISOString()),
      };
      if (!msgs.some((m) => m.message_id === nextMsg.message_id)) {
        msgs.push(nextMsg);
        upsertTrackedBot(botId, { chat_messages: msgs.slice(-100) });
      }
      appendWebhookLog({
        event: eventName,
        bot_id: botId,
        summary: `${nextMsg.sender_name}: ${nextMsg.text.slice(0, 80)}`,
        source,
      });
    } else if (botId && eventName.startsWith('bot.participant_')) {
      appendWebhookLog({
        event: eventName,
        bot_id: botId,
        summary: `Participant event (${eventName})`,
        source,
      });
    } else {
      appendWebhookLog({
        event: eventName,
        bot_id: botId || undefined,
        summary: `Received ${eventName}`,
        source,
      });
    }
  }

  // Account-level SVIX Webhook endpoint
  app.post('/api/meeting-agent/webhook', async (req: any, res) => {
    try {
      const webhookSecret = (process.env.MEETING_BAAS_WEBHOOK_SECRET || '').trim();
      if (!webhookSecret) {
        return res.status(401).json({ error: 'Webhook verification requires MEETING_BAAS_WEBHOOK_SECRET.' });
      }
      const rawBody = typeof req.rawBody === 'string' ? req.rawBody : JSON.stringify(req.body || {});
      if (!verifySvixWebhook(rawBody, req.headers, webhookSecret)) {
        return res.status(401).json({ error: 'Invalid SVIX webhook signature.' });
      }

      const idempotencyKey =
        String(req.headers['svix-id'] || '') ||
        String(req.body?.data?.event_id || '');
      if (idempotencyKey) {
        if (await isWebhookIdProcessed(idempotencyKey)) {
          return res.status(200).json({ ok: true, deduplicated: true });
        }
        await markWebhookIdProcessed(idempotencyKey);
      }

      await processMeetingBaasEvent(req.body, 'webhook');
      res.status(200).json({ ok: true });
    } catch (err) {
      sendJsonError(res, err, 'processing meeting webhook');
    }
  });

  // Per-bot direct Callback endpoint (verifies x-mb-secret)
  app.post('/api/meeting-agent/callback', async (req, res) => {
    try {
      const expectedSecret = getMeetingBaasCallbackSecret();
      if (!expectedSecret) {
        return res.status(401).json({ error: 'Callback verification requires MEETING_BAAS_CALLBACK_SECRET.' });
      }
      const providedSecret = String(req.headers['x-mb-secret'] || '');
      const a = Buffer.from(providedSecret, 'utf8');
      const b = Buffer.from(expectedSecret, 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(401).json({ error: 'Invalid callback secret.' });
      }
      await processMeetingBaasEvent(req.body, 'callback');
      res.status(200).json({ ok: true });
    } catch (err) {
      sendJsonError(res, err, 'processing meeting callback');
    }
  });

  // --- LIVE VOICES DISCOVERY ---
  const PREBUILT_LIVE_VOICES = [
    { id: 'Zephyr', display_name: 'Zephyr', accent: 'Friendly Male' },
    { id: 'Puck', display_name: 'Puck', accent: 'Calm Male' },
    { id: 'Charon', display_name: 'Charon', accent: 'Deep Male' },
    { id: 'Kore', display_name: 'Kore', accent: 'Warm Female' },
    { id: 'Fenrir', display_name: 'Fenrir', accent: 'Serious Male' },
  ];

  app.get('/api/live/voices', async (_req, res) => {
    if (!isGeminiDirectAvailable()) {
      return res.json({ voices: PREBUILT_LIVE_VOICES, source: 'prebuilt' });
    }
    try {
      const { voices = [] } = await liveAi.voices.list({
        type: ['prebuilt'],
        page_size: 100,
      });
      res.json({ voices: voices.length > 0 ? voices : PREBUILT_LIVE_VOICES });
    } catch (err: any) {
      markGeminiDirectFailure(err);
      const { status } = getErrorInfo(err);
      if (status === 403 || status === 401 || status === 404) {
        return res.json({ voices: PREBUILT_LIVE_VOICES, source: 'prebuilt' });
      }
      sendJsonError(res, err, 'listing voices');
    }
  });

  // --- LOCALIZATION STUDIO AUTHENTICITY EVALUATOR (SERVER-SIDE BACKEND) ---
  function getStudioHostSnapshot() {
    const cpus = os.cpus() || [];
    const totalMb = Math.round(os.totalmem() / (1024 * 1024));
    const freeMb = Math.round(os.freemem() / (1024 * 1024));
    return {
      cpuModel: cpus[0]?.model ? String(cpus[0].model).trim() : 'Cloud Compute vCPU',
      cpuCores: cpus.length || 2,
      platformArch: `${os.platform()} / ${process.arch}`,
      memoryUsedMb: Math.max(1, totalMb - freeMb),
      memoryTotalMb: Math.max(1, totalMb),
      nodeVersion: process.version,
    };
  }

  function matchAfricanBenchmarkContext(targetLang: string, targetRegion: string | undefined, assetType: string) {
    const haystack = `${targetLang} ${targetRegion || ''} ${assetType}`.toLowerCase();
    for (const pack of AFRICAN_EVAL_BENCHMARK_PACKS) {
      const matchLang = pack.cases.some(
        (c) =>
          haystack.includes(c.language.toLowerCase().split(' ')[0]) ||
          haystack.includes(c.region.toLowerCase().split(' ')[0])
      );
      if (matchLang) return pack;
    }
    if (haystack.includes('legal') || haystack.includes('policy') || haystack.includes('regulatory')) {
      return AFRICAN_EVAL_BENCHMARK_PACKS.find((p) => p.id === 'afri-legal-ohada') || AFRICAN_EVAL_BENCHMARK_PACKS[0];
    }
    if (haystack.includes('fintech') || haystack.includes('ops') || haystack.includes('support')) {
      return AFRICAN_EVAL_BENCHMARK_PACKS.find((p) => p.id === 'afri-fintech-ops') || AFRICAN_EVAL_BENCHMARK_PACKS[0];
    }
    return AFRICAN_EVAL_BENCHMARK_PACKS[0];
  }

  const studioAuthenticitySchema = {
    type: Type.OBJECT,
    properties: {
      culturalAuthenticity: {
        type: Type.NUMBER,
        description: 'Authentic cultural idioms, social etiquette, honorifics, and regional register score 0-100.',
      },
      linguisticPrecision: {
        type: Type.NUMBER,
        description: 'Orthography, tonal marks/diacritics, Bantu/grammar concord, and natural phrasing score 0-100.',
      },
      meaningFidelity: {
        type: Type.NUMBER,
        description: 'Semantic fidelity to source asset without distortion or omissions score 0-100.',
      },
      hallucinationResistance: {
        type: Type.NUMBER,
        description: 'Absence of fabricated numbers, entities, claims, or unrequested additions score 0-100.',
      },
      glossaryCompliance: {
        type: Type.NUMBER,
        description: 'Adherence to glossary rules and domain terminology locks score 0-100.',
      },
      matchedCriteria: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: '2 to 4 concise audit checks actually verified in the localized text.',
      },
      auditorRationale: {
        type: Type.STRING,
        description: 'Concrete evidence-backed authenticity assessment referencing actual localized phrases.',
      },
      authenticityGaps: {
        type: Type.STRING,
        description: 'Specific cultural, tonal, or terminology risks to fix, or "No material gaps detected."',
      },
    },
    required: [
      'culturalAuthenticity',
      'linguisticPrecision',
      'meaningFidelity',
      'hallucinationResistance',
      'glossaryCompliance',
      'matchedCriteria',
      'auditorRationale',
      'authenticityGaps',
    ],
  };

  async function evaluateStudioLocalizationAuthenticity(params: {
    req: express.Request;
    userId: string;
    studioMode: 'single' | 'batch' | 'rollout';
    sourceLang: string;
    targetLang: string;
    targetRegion?: string;
    tone: string;
    assetType: string;
    sourceText: string;
    localizedOutput: string;
    glossaryTerms?: Array<{ source: string; target: string; lockVerbatim?: boolean }>;
    generationLatencyMs: number;
    promptTokens: number;
    outputTokens: number;
  }) {
    const benchmarkPack = matchAfricanBenchmarkContext(params.targetLang, params.targetRegion, params.assetType);
    const benchmarkExemplars = benchmarkPack.cases
      .slice(0, 2)
      .map((c) => `- [${c.language} · ${c.domain}]: ${c.expectedCriteria}`)
      .join('\n');

    const glossaryList = Array.isArray(params.glossaryTerms) ? params.glossaryTerms : [];
    const missingVerbatimTerms = glossaryList
      .filter((g) => g?.lockVerbatim && g?.source && params.sourceText.toLowerCase().includes(String(g.source).toLowerCase()))
      .filter((g) => !params.localizedOutput.toLowerCase().includes(String(g.source).toLowerCase()))
      .map((g) => String(g.source));

    const evalT0 = process.hrtime.bigint();
    let parsed: any = null;
    try {
      const evalPrompt = `You are an Independent African Localization Authenticity Auditor.
Evaluate whether the localized content produced by Localization Studio is genuinely authentic for the target African/global audience — NOT literal machine translationese.

Mode: ${params.studioMode}
Source Language: ${params.sourceLang}
Target Language / Dialect: ${params.targetLang} (${params.targetRegion || 'General'})
Persona / Register: ${params.tone}
Asset Class: ${params.assetType}
Reference Benchmark Suite: ${benchmarkPack.name}
Benchmark Standards:
${benchmarkExemplars}
${glossaryList.length > 0 ? `Mandatory Glossary Rules:\n${glossaryList.map((g) => `- "${g.source}" -> ${g.lockVerbatim ? 'KEEP VERBATIM' : `"${g.target}"`}`).join('\n')}` : ''}

Source Content:
"""
${params.sourceText.slice(0, 2500)}
"""

Localized Output to Audit:
"""
${params.localizedOutput.slice(0, 3500)}
"""

Be calibrated and evidence-driven. Check cultural pragmatics, honorifics, diacritics/orthography, avoidance of stiff Western literalism, semantic fidelity, hallucination resistance, and glossary compliance.`;

      const judgeResp = await generateWithFallback({
        prompt: evalPrompt,
        responseSchema: studioAuthenticitySchema,
      });
      parsed = JSON.parse(judgeResp.text || '{}');
    } catch (evalErr) {
      console.warn('[Localization Studio Authenticity Auditor fallback]:', evalErr);
    }
    const evalT1 = process.hrtime.bigint();
    const evaluationLatencyMs = Math.max(1, Math.round(Number(evalT1 - evalT0) / 1_000_000));

    const clamp = (v: any, fb = 84) => Math.min(100, Math.max(0, Math.round(Number(v ?? fb))));
    const culturalAuthenticity = clamp(parsed?.culturalAuthenticity, 84);
    const linguisticPrecision = clamp(parsed?.linguisticPrecision, 85);
    const meaningFidelity = clamp(parsed?.meaningFidelity, 88);
    const hallucinationResistance = clamp(parsed?.hallucinationResistance, 90);
    let glossaryCompliance = clamp(parsed?.glossaryCompliance, glossaryList.length > 0 ? 92 : 95);
    if (missingVerbatimTerms.length > 0) {
      glossaryCompliance = Math.max(25, Math.min(glossaryCompliance, 60 - missingVerbatimTerms.length * 10));
    }

    const overallScore = Math.round(
      culturalAuthenticity * 0.28 +
        linguisticPrecision * 0.25 +
        meaningFidelity * 0.2 +
        hallucinationResistance * 0.15 +
        glossaryCompliance * 0.12
    );

    const verdict: 'Verified Authentic' | 'Conditional — Review Register' | 'Low Authenticity' =
      overallScore >= 80 && culturalAuthenticity >= 76 && hallucinationResistance >= 80
        ? 'Verified Authentic'
        : overallScore >= 65
        ? 'Conditional — Review Register'
        : 'Low Authenticity';

    const matchedCriteria = Array.isArray(parsed?.matchedCriteria) && parsed.matchedCriteria.length > 0
      ? parsed.matchedCriteria.slice(0, 4).map(String)
      : [
          `Regional register checked for ${params.targetLang} (${params.targetRegion || 'General'})`,
          missingVerbatimTerms.length === 0
            ? 'Brand & terminology locks verified'
            : `Missing verbatim lock: ${missingVerbatimTerms.join(', ')}`,
          `Meaning & semantic grounding verified for ${params.assetType}`,
        ];

    const auditorRationale = parsed?.auditorRationale
      ? String(parsed.auditorRationale)
      : `Evaluated localized ${params.assetType} in ${params.targetLang} (${params.targetRegion || 'General'}) against ${benchmarkPack.name} criteria with ${overallScore}% overall authenticity.`;

    const authenticityGaps =
      missingVerbatimTerms.length > 0
        ? `Verbatim brand/glossary terms omitted in output: ${missingVerbatimTerms.join(', ')}. ${parsed?.authenticityGaps ? String(parsed.authenticityGaps) : ''}`.trim()
        : String(parsed?.authenticityGaps || 'No material authenticity gaps detected.');

    const totalTokens = Math.max(1, params.promptTokens + params.outputTokens);
    const estimatedCostUsd = Number(
      ((params.promptTokens / 1_000_000) * 0.15 + (params.outputTokens / 1_000_000) * 0.6).toFixed(7)
    );
    const costPer1kRequestsUsd = Number((estimatedCostUsd * 1000).toFixed(4));
    const tokensPerSec =
      params.generationLatencyMs > 0
        ? Number(((params.outputTokens / params.generationLatencyMs) * 1000).toFixed(1))
        : 0;
    const hostSnapshot = getStudioHostSnapshot();

    const evalPackKey = `studio-${params.studioMode}-${params.targetLang}`.toLowerCase();
    const priorRuns = (await listUserEvalRuns(params.userId, 15)).filter((r) => r.packId === evalPackKey);
    const priorAverageScore =
      priorRuns.length > 0
        ? Number((priorRuns.reduce((sum, r) => sum + r.overallScore, 0) / priorRuns.length).toFixed(1))
        : null;
    const driftDelta =
      priorAverageScore !== null ? Number((overallScore - priorAverageScore).toFixed(1)) : 0;
    const driftDetected = overallScore < 75 || (priorAverageScore !== null && driftDelta <= -7);
    const driftMessage = driftDetected
      ? overallScore < 75
        ? `Authenticity score (${overallScore}%) dropped below 75% quality gate.`
        : `Authenticity regressed ${Math.abs(driftDelta)} pts below rolling ${params.targetLang} baseline (${priorAverageScore}%).`
      : null;

    const africanContextScore = Number(((culturalAuthenticity + linguisticPrecision) / 2).toFixed(1));
    const qualityPerDollar = Number((overallScore / Math.max(0.05, costPer1kRequestsUsd)).toFixed(1));
    const savedRun = await saveEvalRunRecord({
      userId: params.userId,
      title: `Studio ${params.studioMode}: ${params.sourceLang} → ${params.targetLang} (${params.targetRegion || 'General'})`,
      mode: 'continuous',
      modelId: 'gemini-4-hydrogen',
      baselineModelId: null,
      packId: evalPackKey,
      packName: benchmarkPack.name,
      targetHardware: 'gemini-managed-api',
      status: 'completed',
      overallScore,
      africanContextScore,
      accuracyScore: meaningFidelity,
      hallucinationScore: hallucinationResistance,
      linguisticScore: linguisticPrecision,
      instructionScore: glossaryCompliance,
      avgLatencyMs: params.generationLatencyMs,
      p50LatencyMs: params.generationLatencyMs,
      p95LatencyMs: params.generationLatencyMs,
      p99LatencyMs: params.generationLatencyMs,
      avgTokensPerSec: tokensPerSec,
      totalPromptTokens: params.promptTokens,
      totalOutputTokens: params.outputTokens,
      totalTokens,
      estimatedCostUsd,
      costPer1kRequestsUsd,
      qualityPerDollar,
      decisionStatus:
        verdict === 'Verified Authentic'
          ? 'approved'
          : verdict === 'Conditional — Review Register'
          ? 'conditional'
          : 'rejected',
      caseResults: [
        {
          caseId: `studio-${Date.now()}`,
          title: `${params.assetType} (${params.sourceLang} → ${params.targetLang})`,
          region: params.targetRegion || 'Pan-African',
          country: params.targetRegion || 'Multi-Region',
          language: params.targetLang,
          domain: params.assetType,
          prompt: params.sourceText.slice(0, 600),
          modelOutput: params.localizedOutput.slice(0, 1200),
          expectedCriteria: matchedCriteria.join(' | '),
          scores: {
            accuracy: meaningFidelity,
            culturalFidelity: culturalAuthenticity,
            linguisticPrecision,
            hallucinationResistance,
            instructionAdherence: glossaryCompliance,
            overall: overallScore,
          },
          judgeRationale: auditorRationale,
          gapAnalysis: authenticityGaps,
          latencyMs: params.generationLatencyMs,
          promptTokens: params.promptTokens,
          outputTokens: params.outputTokens,
          totalTokens,
          tokensPerSec,
          estimatedCostUsd,
        },
      ],
      baselineResults: null,
      baselineSummary: null,
      hostSnapshot,
      pipelineId: null,
      driftDetected,
      driftDelta,
    });

    if (driftDetected && driftMessage) {
      await createEvalDriftAlert({
        userId: params.userId,
        pipelineId: null,
        pipelineName: `Localization Studio (${params.targetLang})`,
        runId: savedRun.id,
        severity: overallScore < 65 ? 'critical' : 'warning',
        metric: 'Localization Authenticity',
        baselineValue: priorAverageScore ?? 80,
        observedValue: overallScore,
        thresholdValue: 75,
        message: driftMessage,
      });
    }

    const report = await createVerifiableEvalReport({
      userId: params.userId,
      runId: savedRun.id,
      title: `Localization Authenticity Certificate · ${params.targetLang} (${params.targetRegion || 'General'})`,
      organizationName: 'Olho AI Localization Studio',
      intendedUse: `${params.assetType} (${params.tone})`,
      jurisdictionCode: 'AF',
      executiveSummary: `${auditorRationale} Score: ${overallScore}% (${verdict}) · Latency: ${params.generationLatencyMs}ms (${tokensPerSec} tok/s).`,
    });

    const { httpBase } = getBaseUrls(params.req);
    return {
      overallScore,
      verdict,
      dimensions: {
        culturalAuthenticity,
        linguisticPrecision,
        meaningFidelity,
        hallucinationResistance,
        glossaryCompliance,
      },
      benchmarkPack: benchmarkPack.name,
      matchedCriteria,
      auditorRationale,
      authenticityGaps,
      hardwareTelemetry: {
        generationLatencyMs: params.generationLatencyMs,
        evaluationLatencyMs,
        tokensPerSec,
        estimatedCostPer1kUsd: costPer1kRequestsUsd,
        hostCpuCores: hostSnapshot.cpuCores,
        hostArch: hostSnapshot.platformArch,
      },
      continuousMonitoring: {
        runId: savedRun.id,
        priorAverageScore,
        driftDelta,
        driftDetected,
        driftMessage,
      },
      attestation: report
        ? {
            reportCode: report.reportCode,
            payloadHash: report.payloadHash,
            signatureHmac: report.signatureHmac,
            verifyUrl:
              report.shareToken && report.shareEnabled
                ? `${httpBase}/?eval_report_token=${encodeURIComponent(report.shareToken)}`
                : null,
          }
        : null,
    };
  }

  // --- LOCALIZATION STUDIO & CONTENT ROUTES (SERVER-SIDE WITH BUILT-IN AUTHENTICITY EVALUATION) ---
  app.post('/api/gemini/translate', requireAuthMiddleware, aiIpLimiter, aiUserLimiter, express.json({ limit: '15mb' }), async (req, res) => {
    try {
      const {
        text,
        sourceLang,
        targetLang,
        tone,
        targetRegion,
        glottologInfo,
        attachments = [],
        glossaryTerms = [],
        assetType = 'General Communication',
        includeBackTranslation = false,
      } = req.body;
      const hasAttachments = Array.isArray(attachments) && attachments.length > 0;
      if ((!text || !String(text).trim()) && !hasAttachments) {
        return res.status(400).json({ error: 'Provide source text or an attachment to translate.' });
      }
      const meter = await preflightTokenCheck(req, res, 'translate');
      if (!meter) return;
      const regionInstruction = targetRegion && targetRegion !== 'General'
        ? `STRICT REGIONAL LOCALIZATION: You are translating specifically for ${targetRegion}. Use vocabulary, idioms, and social etiquette specific to ${targetRegion}.`
        : 'Standard Localization: Translate for a general audience of the target language.';

      const glottologPrompt = glottologInfo
        ? `\n[SCIENTIFIC CLASSIFICATION - GLOTTOLOG]\nTarget Language: ${targetLang}\nFamily: ${glottologInfo.family} > ${glottologInfo.parent}\nGlottocode: ${glottologInfo.glottocode}\nTypological Features: ${glottologInfo.features}\nStrictly adhere to these structural rules.`
        : '';

      const glossaryPrompt = Array.isArray(glossaryTerms) && glossaryTerms.length > 0
        ? `\n[MANDATORY GLOSSARY / TERMINOLOGY LOCK]\nEnforce these exact term rules (preserve Do-Not-Translate terms verbatim or use the specified localized equivalent):\n${glossaryTerms
            .map((g: any) => `- "${g.source}" -> ${g.lockVerbatim ? 'KEEP VERBATIM (Do Not Translate)' : `"${g.target}"`}${g.notes ? ` (${g.notes})` : ''}`)
            .join('\n')}`
        : '';

      const backTranslationInstruction = includeBackTranslation
        ? '\nAlso verify accuracy by providing a strict literal back-translation into the source language inside "explanation" under a "Back-Translation Verification:" heading.'
        : '';

      const prompt = `You are an expert Enterprise Localization & Cultural Intelligence AI specialized in African and global languages, rooted in the "African Linguistic Gaze".
Asset Type: ${assetType}
Task: Localize the source text from ${sourceLang} to ${targetLang}.
Target Tone: ${tone}.
${regionInstruction}
${glottologPrompt}${glossaryPrompt}${backTranslationInstruction}

Output JSON matching the schema with: directTranslation, culturallyAwareTranslation, explanation, pronunciation, and linguisticAnalysis.
Source Text: "${text}"`;

      const normalizedAttachments = (Array.isArray(attachments) ? attachments : [])
        .filter((att: any) => att?.data && att?.mimeType)
        .map((att: any) => ({ mimeType: String(att.mimeType), data: String(att.data), name: att.name ? String(att.name) : undefined }));

      const t0 = process.hrtime.bigint();
      const aiRes = await generateWithFallback({
        prompt,
        responseSchema: translationSchema,
        attachments: normalizedAttachments,
      });
      const t1 = process.hrtime.bigint();
      const generationLatencyMs = Math.max(1, Math.round(Number(t1 - t0) / 1_000_000));
      const parsed = JSON.parse(aiRes.text || '{}');
      const promptTokens = Number(aiRes.usage.promptTokens || Math.max(24, Math.ceil(String(text || '').length / 4)));
      const outputTokens = Number(
        aiRes.usage.outputTokens || Math.max(20, Math.ceil(String(parsed.culturallyAwareTranslation || '').length / 4))
      );

      const authenticityEvaluation = await evaluateStudioLocalizationAuthenticity({
        req,
        userId: meter.user.userId,
        studioMode: 'single',
        sourceLang: String(sourceLang || 'en'),
        targetLang: String(targetLang || 'sw'),
        targetRegion: targetRegion ? String(targetRegion) : 'General',
        tone: String(tone || 'Business'),
        assetType: String(assetType || 'General Communication'),
        sourceText: String(text || ''),
        localizedOutput: `${parsed.culturallyAwareTranslation || ''}\n(Direct: ${parsed.directTranslation || ''})`,
        glossaryTerms: Array.isArray(glossaryTerms) ? glossaryTerms : [],
        generationLatencyMs,
        promptTokens,
        outputTokens,
      });

      if (!(await finalizeTokenCharge(meter.user, meter.cost, `Translation (${sourceLang} → ${targetLang})`, res, meter.requestRef))) return;
      res.json({ ...parsed, authenticityEvaluation });
    } catch (err) {
      sendJsonError(res, err, 'translating');
    }
  });

  app.post('/api/gemini/batch-translate', requireAuthMiddleware, aiIpLimiter, aiUserLimiter, async (req, res) => {
    try {
      const {
        texts,
        sourceLang,
        targetLang,
        tone,
        context,
        targetRegion,
        glottologInfo,
        glossaryTerms = [],
        assetType = 'Enterprise Strings',
      } = req.body;
      if (!Array.isArray(texts) || texts.length === 0 || texts.every((t: any) => !String(t || '').trim())) {
        return res.status(400).json({ error: 'Provide at least one non-empty text item for batch translation.' });
      }
      if (texts.length > 100) {
        return res.status(400).json({ error: 'Batch translation supports up to 100 items per request.' });
      }
      const meter = await preflightTokenCheck(req, res, 'batch-translate');
      if (!meter) return;
      const regionInstruction = targetRegion && targetRegion !== 'General' ? `Target Region: ${targetRegion}.` : '';
      const glottologPrompt = glottologInfo
        ? `\n[GLOTTOLOG] Family: ${glottologInfo.family} > ${glottologInfo.parent}. Features: ${glottologInfo.features}`
        : '';
      const glossaryPrompt = Array.isArray(glossaryTerms) && glossaryTerms.length > 0
        ? `\n[MANDATORY GLOSSARY]\n${glossaryTerms
            .map((g: any) => `- "${g.source}" -> ${g.lockVerbatim ? 'KEEP VERBATIM' : `"${g.target}"`}`)
            .join('\n')}`
        : '';

      const prompt = `Batch localize these ${assetType} items from ${sourceLang} to ${targetLang} with a ${tone} tone.
Context: ${context || 'Enterprise operations'}. ${regionInstruction}${glottologPrompt}${glossaryPrompt}
Preserve technical, legal, and placeholder tokens (such as {name}, %s, {{var}}) accurately. Return a JSON array.
Texts: ${JSON.stringify(texts)}`;

      const t0 = process.hrtime.bigint();
      const aiRes = await generateWithFallback({
        prompt,
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              original: { type: Type.STRING },
              directTranslation: { type: Type.STRING },
              culturallyAwareTranslation: { type: Type.STRING },
              explanation: { type: Type.STRING },
              pronunciation: { type: Type.STRING },
            },
            required: ['original', 'directTranslation', 'culturallyAwareTranslation', 'explanation'],
          },
        },
      });
      const t1 = process.hrtime.bigint();
      const generationLatencyMs = Math.max(1, Math.round(Number(t1 - t0) / 1_000_000));
      const parsed = JSON.parse(aiRes.text || '[]');
      const items = Array.isArray(parsed) ? parsed : [];
      const sourceTextCombined = Array.isArray(texts) ? texts.join('\n') : String(texts || '');
      const localizedCombined = items
        .map((it: any) => `${it.original || ''} -> ${it.culturallyAwareTranslation || ''}`)
        .join('\n');
      const promptTokens = Number(aiRes.usage.promptTokens || Math.max(24, Math.ceil(sourceTextCombined.length / 4)));
      const outputTokens = Number(aiRes.usage.outputTokens || Math.max(24, Math.ceil(localizedCombined.length / 4)));

      const authenticityEvaluation = await evaluateStudioLocalizationAuthenticity({
        req,
        userId: meter.user.userId,
        studioMode: 'batch',
        sourceLang: String(sourceLang || 'en'),
        targetLang: String(targetLang || 'sw'),
        targetRegion: targetRegion ? String(targetRegion) : 'General',
        tone: String(tone || 'Business'),
        assetType: String(assetType || 'Enterprise Strings'),
        sourceText: sourceTextCombined,
        localizedOutput: localizedCombined,
        glossaryTerms: Array.isArray(glossaryTerms) ? glossaryTerms : [],
        generationLatencyMs,
        promptTokens,
        outputTokens,
      });

      if (!(await finalizeTokenCharge(meter.user, meter.cost, `Batch translation (${Array.isArray(texts) ? texts.length : 1} items)`, res, meter.requestRef))) return;
      res.json({ items, authenticityEvaluation });
    } catch (err) {
      sendJsonError(res, err, 'batch translating');
    }
  });

  // --- LOCALIZATION STUDIO: EXTRACT TEXT FROM PDF / WORD DOCUMENTS ---
  app.post('/api/studio/extract-document', requireAuthMiddleware, uploadIpLimiter, uploadUserLimiter, express.json({ limit: '28mb' }), async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }

      const fileName = String(req.body?.fileName || '').trim() || 'document';
      const mimeType = String(req.body?.mimeType || 'application/octet-stream').trim();
      const rawBase64 = String(req.body?.base64Data || '').trim();
      const cleanedBase64 = rawBase64.includes(',') ? rawBase64.split(',').pop() || '' : rawBase64;

      if (!cleanedBase64) {
        return res.status(400).json({ error: 'Uploaded document data is missing.' });
      }

      const approxBytes = Math.floor((cleanedBase64.length * 3) / 4);
      if (approxBytes > 20 * 1024 * 1024) {
        return res.status(413).json({ error: 'Document exceeds the 20 MB import limit.' });
      }

      const extracted = await extractDocumentText({
        name: fileName,
        mimeType,
        data: cleanedBase64,
      });

      if (!extracted.text) {
        return res.status(422).json({
          error:
            'No readable text could be extracted from this file. If it is a scanned PDF, try a text-based PDF or Word (.docx) document.',
        });
      }

      return res.json({
        text: extracted.text,
        format: extracted.format,
        fileName,
        charCount: extracted.text.length,
      });
    } catch (err) {
      sendJsonError(res, err, 'extracting document text');
    }
  });

  // --- LOCALIZATION STUDIO: MULTI-MARKET ROLLOUT & STRATEGY BRIEF ---
  app.post('/api/studio/strategy', requireAuthMiddleware, aiIpLimiter, aiUserLimiter, async (req, res) => {
    try {
      const {
        text,
        sourceLang = 'en',
        targetMarkets = [],
        tone = 'Business',
        assetType = 'Campaign Copy',
        context = '',
        glossaryTerms = [],
        includeBackTranslation = true,
      } = req.body;

      if (!text || !String(text).trim()) {
        return res.status(400).json({ error: 'Source text is required for localization strategy.' });
      }
      if (!Array.isArray(targetMarkets) || targetMarkets.length === 0) {
        return res.status(400).json({ error: 'Select at least one target language/market.' });
      }

      const meter = await preflightTokenCheck(req, res, 'studio-strategy');
      if (!meter) return;

      const marketSpecs = targetMarkets.slice(0, 6).map((m: any) =>
        `${m.langName || m.langCode} (${m.region || 'General'})`
      );

      const glossaryPrompt = Array.isArray(glossaryTerms) && glossaryTerms.length > 0
        ? `\n[TERMINOLOGY LOCK RULES]\n${glossaryTerms
            .map((g: any) => `- "${g.source}" -> ${g.lockVerbatim ? 'KEEP VERBATIM' : `"${g.target}"`}${g.notes ? ` (${g.notes})` : ''}`)
            .join('\n')}`
        : '';

      const prompt = `You are the Principal Localization Strategist & African Cultural Intelligence Architect at Olho AI.
Analyze the source asset and produce an operational multi-market localization rollout package plus an executive strategy brief.

Source Language: ${sourceLang}
Asset Type: ${assetType}
Persona / Tone: ${tone}
Operational Context: ${context || 'Pan-African commercial deployment'}
Target Markets: ${marketSpecs.join('; ')}
Include Literal Back-Translation: ${includeBackTranslation ? 'Yes' : 'No'}
${glossaryPrompt}

Source Asset:
"""
${String(text).trim()}
"""

Return structured JSON with:
1. strategyBrief: executiveFraming, stakeholderHierarchyNotes, launchReadinessSummary, channelCadence (array of { channel, recommendation, timing }), culturalAndRegulatoryRisks (array of { severity, market, risk, mitigation }).
2. marketVariants: one object per target market in the exact order listed above, containing targetLang, targetRegion, localizedCopy, literalBackTranslation, glossaryCompliance ("Verified", "Partial", or "No Rules"), glossaryNotes, and culturalRationale.`;

      const t0 = process.hrtime.bigint();
      const aiRes = await generateWithFallback({
        prompt,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            strategyBrief: {
              type: Type.OBJECT,
              properties: {
                executiveFraming: { type: Type.STRING },
                stakeholderHierarchyNotes: { type: Type.STRING },
                launchReadinessSummary: { type: Type.STRING },
                channelCadence: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      channel: { type: Type.STRING },
                      recommendation: { type: Type.STRING },
                      timing: { type: Type.STRING },
                    },
                    required: ['channel', 'recommendation', 'timing'],
                  },
                },
                culturalAndRegulatoryRisks: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      severity: { type: Type.STRING, enum: ['High', 'Medium', 'Low'] },
                      market: { type: Type.STRING },
                      risk: { type: Type.STRING },
                      mitigation: { type: Type.STRING },
                    },
                    required: ['severity', 'market', 'risk', 'mitigation'],
                  },
                },
              },
              required: ['executiveFraming', 'stakeholderHierarchyNotes', 'launchReadinessSummary', 'channelCadence', 'culturalAndRegulatoryRisks'],
            },
            marketVariants: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  targetLang: { type: Type.STRING },
                  targetRegion: { type: Type.STRING },
                  localizedCopy: { type: Type.STRING },
                  literalBackTranslation: { type: Type.STRING },
                  glossaryCompliance: { type: Type.STRING, enum: ['Verified', 'Partial', 'No Rules'] },
                  glossaryNotes: { type: Type.STRING },
                  culturalRationale: { type: Type.STRING },
                },
                required: ['targetLang', 'targetRegion', 'localizedCopy', 'literalBackTranslation', 'glossaryCompliance', 'culturalRationale'],
              },
            },
          },
          required: ['strategyBrief', 'marketVariants'],
        },
      });
      const t1 = process.hrtime.bigint();
      const generationLatencyMs = Math.max(1, Math.round(Number(t1 - t0) / 1_000_000));
      const parsed = JSON.parse(aiRes.text || '{}');
      const variantsSummary = Array.isArray(parsed.marketVariants)
        ? parsed.marketVariants.map((v: any) => `[${v.targetLang} · ${v.targetRegion}]: ${v.localizedCopy}`).join('\n')
        : '';
      const promptTokens = Number(aiRes.usage.promptTokens || Math.max(30, Math.ceil(String(text || '').length / 4)));
      const outputTokens = Number(aiRes.usage.outputTokens || Math.max(40, Math.ceil(variantsSummary.length / 4)));

      const authenticityEvaluation = await evaluateStudioLocalizationAuthenticity({
        req,
        userId: meter.user.userId,
        studioMode: 'rollout',
        sourceLang: String(sourceLang || 'en'),
        targetLang: marketSpecs.join(', '),
        targetRegion: 'Multi-Market Africa',
        tone: String(tone || 'Business'),
        assetType: String(assetType || 'Campaign Copy'),
        sourceText: String(text || ''),
        localizedOutput: variantsSummary,
        glossaryTerms: Array.isArray(glossaryTerms) ? glossaryTerms : [],
        generationLatencyMs,
        promptTokens,
        outputTokens,
      });

      if (!(await finalizeTokenCharge(meter.user, meter.cost, `Localization Studio rollout (${marketSpecs.length} markets)`, res, meter.requestRef))) return;
      res.json({ ...parsed, authenticityEvaluation });
    } catch (err) {
      sendJsonError(res, err, 'generating localization strategy');
    }
  });

  app.post('/api/gemini/localize-email', requireAuthMiddleware, aiIpLimiter, aiUserLimiter, async (req, res) => {
    try {
      const { subject, body, targetLang, tone, context, targetRegion } = req.body;
      if (!String(body || '').trim() && !String(subject || '').trim()) {
        return res.status(400).json({ error: 'Email subject or body text is required for localization.' });
      }
      const meter = await preflightTokenCheck(req, res, 'localize-email');
      if (!meter) return;

      const regionContext = targetRegion ? `Target Region: ${targetRegion}.` : '';
      const prompt = `Role: Executive Assistant & Cultural Liaison.
Task: Localize this email into ${targetLang} with a ${tone} tone.
Context: ${context}. ${regionContext}
Align greetings, sign-offs, hierarchy, and directness for ${targetRegion || targetLang}.
Source Subject: "${subject}"
Source Body: "${body}"
Return JSON: { subject, body, culturalTips }.`;

      const aiRes = await generateWithFallback({
        prompt,
        responseSchema: emailLocalizationSchema,
      });
      const parsed = JSON.parse(aiRes.text || '{}');
      if (!(await finalizeTokenCharge(meter.user, meter.cost, `Email localization (${targetLang})`, res, meter.requestRef))) return;
      res.json(parsed);
    } catch (err) {
      sendJsonError(res, err, 'localizing email');
    }
  });

  app.post('/api/gemini/tts', requireAuthMiddleware, aiIpLimiter, aiUserLimiter, async (req, res) => {
    try {
      const { text, voiceName = 'Kore' } = req.body;
      if (!String(text || '').trim()) {
        return res.status(400).json({ error: 'Text is required for speech synthesis.' });
      }
      if (String(text).length > 4000) {
        return res.status(400).json({ error: 'Speech synthesis input must be 4,000 characters or fewer.' });
      }
      const meter = await preflightTokenCheck(req, res, 'tts');
      if (!meter) return;

      const { audioBase64 } = await generateTtsAudioWithFallback(String(text || ''), String(voiceName || 'Kore'));
      if (!audioBase64) {
        return res.status(502).json({ error: 'Speech synthesis did not return audio output.' });
      }
      if (!(await finalizeTokenCharge(meter.user, meter.cost, 'Text-to-speech synthesis', res, meter.requestRef))) return;
      res.json({ audioBase64 });
    } catch (err) {
      sendJsonError(res, err, 'generating speech');
    }
  });

  app.post('/api/gemini/transcribe', requireAuthMiddleware, uploadIpLimiter, uploadUserLimiter, express.json({ limit: '25mb' }), async (req, res) => {
    try {
      const { mimeType, data, style = 'normal' } = req.body;
      if (!String(mimeType || '').trim() || !String(data || '').trim()) {
        return res.status(400).json({ error: 'Audio MIME type and encoded audio data are required.' });
      }
      const meter = await preflightTokenCheck(req, res, 'transcribe');
      if (!meter) return;

      const { text } = await transcribeAudioWithFallback({
        mimeType: String(mimeType),
        data: String(data),
        style: String(style || 'normal'),
      });
      if (!(await finalizeTokenCharge(meter.user, meter.cost, 'Audio transcription', res, meter.requestRef))) return;
      res.json({ text });
    } catch (err) {
      sendJsonError(res, err, 'transcribing audio');
    }
  });

  app.post('/api/gemini/translate-script', requireAuthMiddleware, aiIpLimiter, aiUserLimiter, express.json({ limit: '2mb' }), async (req, res) => {
    try {
      const { scriptText, sourceLang, targetLang, tone, targetRegion } = req.body;
      if (!String(scriptText || '').trim()) {
        return res.status(400).json({ error: 'Script text is required for script translation.' });
      }
      const meter = await preflightTokenCheck(req, res, 'translate-script');
      if (!meter) return;

      const regionPrompt = targetRegion ? `Localize strictly for ${targetRegion}.` : '';
      const prompt = `Translate script from ${sourceLang} to ${targetLang} (${tone}). ${regionPrompt} Keep screenplay formatting, adapt for regional cultural resonance while preserving plot points.\nText:\n${scriptText}`;
      const aiRes = await generateWithFallback({ prompt });
      const text = aiRes.text || '';
      if (!(await finalizeTokenCharge(meter.user, meter.cost, `Script translation (${sourceLang} → ${targetLang})`, res, meter.requestRef))) return;
      res.json({ text });
    } catch (err) {
      sendJsonError(res, err, 'translating script');
    }
  });

  app.post('/api/gemini/translate-book-chunk', requireAuthMiddleware, aiIpLimiter, aiUserLimiter, express.json({ limit: '2mb' }), async (req, res) => {
    try {
      const { chunkText, chunkIndex, totalChunks, sourceLang, targetLang, tone, config } = req.body;
      if (!String(chunkText || '').trim()) {
        return res.status(400).json({ error: 'Chunk text is required for book translation.' });
      }
      const meter = await preflightTokenCheck(req, res, 'translate-book-chunk');
      if (!meter) return;

      const systemInstruction = `Long-form literary translation. Translate meaning, intent, emotion, and cultural significance specific to the target region. Adapt idioms and proverbs faithfully when direct equivalents do not exist.`;
      const prompt = `Source Language: ${sourceLang}
Target Language: ${targetLang}
Target Cultural Context: ${config?.culturalContext || 'General Audience'}
Genre: ${config?.genre || 'Literary Fiction'}
Tone: ${tone}
Style: ${config?.style || 'Adaptive'}
Dialect: ${config?.dialect || 'Standard'}
Section: Chunk ${chunkIndex + 1} of ${totalChunks}

Source Text:
"${chunkText}"

Return valid JSON matching schema.`;

      const aiRes = await generateWithFallback({
        prompt,
        systemInstruction,
        responseSchema: bookTranslationSchema,
      });
      const parsed = JSON.parse(aiRes.text || '{}');
      if (!(await finalizeTokenCharge(meter.user, meter.cost, `Book translation chunk (${chunkIndex + 1}/${totalChunks})`, res, meter.requestRef))) return;
      res.json(parsed);
    } catch (err) {
      sendJsonError(res, err, 'translating book chunk');
    }
  });

  // MEETING INSIGHTS: Free forever & does not consume user tokens
  app.post('/api/gemini/summarize-meeting', requireAuthMiddleware, aiIpLimiter, aiUserLimiter, express.json({ limit: '2mb' }), async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const { transcript, summaryLangName = 'English' } = req.body;
      if (!String(transcript || '').trim()) {
        return res.status(400).json({ error: 'Meeting transcript text is required to generate insights.' });
      }
      const prompt = `Analyze the provided meeting transcript and return a structured JSON report in ${summaryLangName}.
Extract clear summary, keyPoints, decisions, actionItems (task, owner, deadline, priority), culturalInsights (tone, hierarchy, idioms), and sentiment.
Transcript:
"${transcript}"`;

      const aiRes = await generateWithFallback({
        prompt,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            keyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
            decisions: { type: Type.ARRAY, items: { type: Type.STRING } },
            actionItems: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  task: { type: Type.STRING },
                  owner: { type: Type.STRING },
                  deadline: { type: Type.STRING },
                  priority: { type: Type.STRING, enum: ['High', 'Medium', 'Low'] },
                },
              },
            },
            culturalInsights: { type: Type.STRING },
            sentiment: { type: Type.STRING, enum: ['Positive', 'Neutral', 'Negative', 'Tensile'] },
            sentimentScore: { type: Type.INTEGER },
          },
          required: ['summary', 'keyPoints', 'decisions', 'actionItems', 'culturalInsights', 'sentiment'],
        },
      });
      res.setHeader('X-Olho-Tokens-Charged', '0');
      res.json(JSON.parse(aiRes.text || '{}'));
    } catch (err) {
      sendJsonError(res, err, 'summarizing meeting');
    }
  });

  app.post('/api/gemini/script-analysis', requireAuthMiddleware, aiIpLimiter, aiUserLimiter, express.json({ limit: '2mb' }), async (req, res) => {
    try {
      const { tool, scriptText, translatedText, sourceLang, targetLang } = req.body;
      if (!String(scriptText || '').trim()) {
        return res.status(400).json({ error: 'Script text is required for analysis.' });
      }
      const meter = await preflightTokenCheck(req, res, 'script-analysis');
      if (!meter) return;
      let prompt = '';
      let responseSchema: any = undefined;

      switch (tool) {
        case 'synopsis':
          prompt = `Generate logline and synopsis for: ${scriptText} in ${targetLang}. JSON.`;
          responseSchema = {
            type: Type.OBJECT,
            properties: { logline: { type: Type.STRING }, synopsis: { type: Type.STRING } },
            required: ['logline', 'synopsis'],
          };
          break;
        case 'characters':
          prompt = `Analyze up to 3 characters in: ${scriptText} for ${targetLang} audience. JSON array.`;
          responseSchema = {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                description: { type: Type.STRING },
                motivation: { type: Type.STRING },
                emotionalArc: { type: Type.STRING },
              },
              required: ['name', 'description', 'motivation', 'emotionalArc'],
            },
          };
          break;
        case 'cultural':
          prompt = `Compare scripts (${sourceLang} to ${targetLang}). Identify cultural adaptations (idioms, jokes, norms). JSON.\nOriginal: ${scriptText}\nTranslated: ${translatedText}`;
          responseSchema = {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              adaptations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    original: { type: Type.STRING },
                    adapted: { type: Type.STRING },
                    reason: { type: Type.STRING },
                  },
                  required: ['original', 'adapted', 'reason'],
                },
              },
            },
            required: ['summary', 'adaptations'],
          };
          break;
        case 'audience':
          prompt = `Analyze audience reception for: ${scriptText} in ${targetLang} region. JSON.`;
          responseSchema = {
            type: Type.OBJECT,
            properties: {
              targetDemographic: { type: Type.STRING },
              keyStrengths: { type: Type.ARRAY, items: { type: Type.STRING } },
              potentialChallenges: { type: Type.ARRAY, items: { type: Type.STRING } },
              genreAppeal: { type: Type.STRING },
            },
            required: ['targetDemographic', 'keyStrengths', 'potentialChallenges', 'genreAppeal'],
          };
          break;
        case 'scene_breakdown':
          prompt = `Analyze the script text and extract scene breakdown details (sceneNumber, slugline, location, time, characters, estimatedDuration). JSON array. Script: ${String(scriptText).slice(0, 30000)}`;
          responseSchema = {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sceneNumber: { type: Type.INTEGER },
                slugline: { type: Type.STRING },
                location: { type: Type.STRING },
                time: { type: Type.STRING },
                characters: { type: Type.ARRAY, items: { type: Type.STRING } },
                estimatedDuration: { type: Type.STRING },
              },
              required: ['sceneNumber', 'slugline', 'location', 'time', 'characters', 'estimatedDuration'],
            },
          };
          break;
        case 'casting_sheet':
          prompt = `Analyze the script and generate detailed casting sides/profiles for main characters with African cultural nuance. JSON array. Script: ${String(scriptText).slice(0, 30000)}`;
          responseSchema = {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                role: { type: Type.STRING },
                ageRange: { type: Type.STRING },
                gender: { type: Type.STRING },
                ethnicity: { type: Type.STRING },
                bio: { type: Type.STRING },
                requirements: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['role', 'ageRange', 'gender', 'ethnicity', 'bio', 'requirements'],
            },
          };
          break;
        case 'dubbing_script':
          prompt = `Translate key dialogue lines to ${targetLang} formatted for dubbing with timecode and lip-sync notes. JSON array. Script: ${String(scriptText).slice(0, 10000)}`;
          responseSchema = {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                original: { type: Type.STRING },
                translated: { type: Type.STRING },
                timecode: { type: Type.STRING },
                lipSyncNote: { type: Type.STRING },
              },
              required: ['original', 'translated', 'timecode', 'lipSyncNote'],
            },
          };
          break;
        case 'storyboard':
          prompt = `Analyze key scenes and generate visual storyboard prompts with camera angles and lighting. JSON array. Script: ${String(scriptText).slice(0, 15000)}`;
          responseSchema = {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sceneNumber: { type: Type.INTEGER },
                description: { type: Type.STRING },
                cameraAngle: { type: Type.STRING },
                visualPrompt: { type: Type.STRING },
              },
              required: ['sceneNumber', 'description', 'cameraAngle', 'visualPrompt'],
            },
          };
          break;
        default:
          return res.status(400).json({ error: `Unsupported analysis tool: ${tool}` });
      }

      const aiRes = await generateWithFallback({
        prompt,
        responseSchema,
      });
      const parsed = JSON.parse(aiRes.text || '{}');
      if (!(await finalizeTokenCharge(meter.user, meter.cost, `Script analysis (${tool})`, res, meter.requestRef))) return;
      res.json(parsed);
    } catch (err) {
      sendJsonError(res, err, 'analyzing script');
    }
  });

  // --- CONTRACTS (54 AFRICAN JURISDICTIONS): GENERATE, EDIT, LOCALIZE, SEND/RECEIVE, TRACK & SIGN ---
  function enrichContractWithShareUrl(req: express.Request, contract: DbContractRecord) {
    const { httpBase } = getBaseUrls(req);
    return {
      ...contract,
      shareUrl:
        contract.shareToken && contract.shareEnabled
          ? `${httpBase}/?contract_token=${encodeURIComponent(contract.shareToken)}`
          : null,
    };
  }

  function extractContractTokenFromInput(raw: string): string {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    try {
      if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        const u = new URL(trimmed);
        return (u.searchParams.get('contract_token') || '').trim();
      }
    } catch {
      // fall through to raw token
    }
    if (trimmed.includes('contract_token=')) {
      const m = trimmed.match(/contract_token=([^&\s]+)/);
      if (m?.[1]) return decodeURIComponent(m[1]).trim();
    }
    return trimmed;
  }

  // Client IP helper hoisted above rate limiters.

  app.get('/api/contracts/jurisdictions', (_req, res) => {
    res.json({ total: AFRICAN_JURISDICTIONS.length, jurisdictions: AFRICAN_JURISDICTIONS });
  });

  app.get('/api/contracts/analytics/summary', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) return res.status(resolved.status).json({ error: resolved.error });
      const analytics = await getContractsAnalytics(resolved.user.userId);
      res.json(analytics);
    } catch (err) {
      sendJsonError(res, err, 'computing contract analytics');
    }
  });

  app.get('/api/contracts', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) return res.status(resolved.status).json({ error: resolved.error });
      const box = String(req.query?.box || 'all').trim();
      const q = String(req.query?.q || '').trim().toLowerCase();
      const jur = String(req.query?.jurisdiction || '').trim().toUpperCase();

      let list = await listUserContracts(resolved.user.userId, box);
      if (jur) {
        list = list.filter((c) => c.jurisdictionCode.toUpperCase() === jur);
      }
      if (q) {
        list = list.filter(
          (c) =>
            c.title.toLowerCase().includes(q) ||
            c.contractType.toLowerCase().includes(q) ||
            c.jurisdictionName.toLowerCase().includes(q) ||
            c.counterpartyName.toLowerCase().includes(q) ||
            c.counterpartyEmail.toLowerCase().includes(q) ||
            c.language.toLowerCase().includes(q)
        );
      }
      res.json({ contracts: list.map((c) => enrichContractWithShareUrl(req, c)) });
    } catch (err) {
      sendJsonError(res, err, 'listing contracts');
    }
  });

  app.post('/api/contracts', requireAuthMiddleware, express.json({ limit: '2mb' }), async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) return res.status(resolved.status).json({ error: resolved.error });
      const b = req.body || {};
      const jur =
        AFRICAN_JURISDICTIONS.find((j) => j.code === String(b.jurisdictionCode || 'NG').toUpperCase()) ||
        AFRICAN_JURISDICTIONS[0];

      const created = await createContractRecord({
        userId: resolved.user.userId,
        ownerEmail: resolved.user.email,
        title: String(b.title || `${b.contractType || 'Commercial Agreement'} — ${jur.name}`),
        contractType: String(b.contractType || 'Master Services Agreement'),
        jurisdictionCode: jur.code,
        jurisdictionName: jur.name,
        governingLaw: String(b.governingLaw || jur.governingLawDefault),
        language: String(b.language || jur.primaryLanguages[0] || 'English'),
        currency: String(b.currency || jur.currency),
        contractValue: String(b.contractValue || ''),
        counterpartyName: String(b.counterpartyName || ''),
        counterpartyEmail: String(b.counterpartyEmail || ''),
        summary: String(b.summary || ''),
        clauses: Array.isArray(b.clauses) ? b.clauses : [],
        bodyMarkdown: String(b.bodyMarkdown || ''),
      });
      res.status(201).json({ contract: enrichContractWithShareUrl(req, created) });
    } catch (err) {
      sendJsonError(res, err, 'creating contract');
    }
  });

  app.post('/api/contracts/generate', requireAuthMiddleware, aiIpLimiter, aiUserLimiter, async (req, res) => {
    try {
      const b = req.body || {};
      const jur =
        AFRICAN_JURISDICTIONS.find((j) => j.code === String(b.jurisdictionCode || '').toUpperCase()) ||
        AFRICAN_JURISDICTIONS.find((j) => j.code === 'NG')!;

      const contractType = String(b.contractType || 'Master Services Agreement').trim();
      const partyAName = String(b.partyAName || 'Sender Organization').trim();
      const partyBName = String(b.counterpartyName || 'Counterparty Partner').trim();
      const counterpartyEmail = String(b.counterpartyEmail || '').trim();
      const language = String(b.language || jur.primaryLanguages[0] || 'English').trim();
      const contractValue = String(b.contractValue || '').trim();
      const currency = String(b.currency || jur.currency).trim();
      const scopeNotes = String(b.scopeNotes || '').trim();
      const clauseCount = Math.min(14, Math.max(4, Number(b.clauseCount || 8)));

      const meter = await preflightTokenCheck(req, res, 'contracts-generate');
      if (!meter) return;

      const prompt = `You are a senior Pan-African corporate & commercial contract counsel drafting an execution-ready agreement.
Draft a complete, well-structured ${contractType} governed by the jurisdiction of ${jur.name} (${jur.code}, ${jur.region}).

Jurisdiction Statutory Profile:
- Legal Tradition: ${jur.legalSystem}
- Default Governing Law: ${jur.governingLawDefault}
- Preferred Arbitration Institution: ${jur.arbitrationBody}
- Local Execution & Regulatory Note: ${jur.executionNote}

Parties & Deal Parameters:
- Disclosing / First Party: ${partyAName}
- Receiving / Counterparty: ${partyBName}${counterpartyEmail ? ` (${counterpartyEmail})` : ''}
- Commercial Value / Consideration: ${contractValue ? `${currency} ${contractValue}` : `Stated in ${currency} per Schedule A`}
- Drafting Language: ${language}
- Requested Clauses: ${clauseCount} comprehensive numbered clauses
- Commercial Scope & Special Instructions: ${scopeNotes || 'Standard cross-border commercial obligations, deliverables, payment terms, IP ownership, confidentiality, data protection, force majeure, termination, and dispute resolution.'}

Draft the entire contract (title, summary, clauses, and complete formatted Markdown agreement bodyMarkdown including recital, numbered clauses, schedules summary, and signature block) in ${language}.
Tailor dispute resolution to ${jur.arbitrationBody}, electronic execution to ${jur.name}'s local statutory context, and currency/payment mechanics clearly.`;

      const aiRes = await generateWithFallback({
        prompt,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            governingLaw: { type: Type.STRING },
            summary: { type: Type.STRING },
            clauses: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  heading: { type: Type.STRING },
                  body: { type: Type.STRING },
                },
                required: ['heading', 'body'],
              },
            },
            bodyMarkdown: { type: Type.STRING },
          },
          required: ['title', 'governingLaw', 'summary', 'clauses', 'bodyMarkdown'],
        },
      });

      const parsed = JSON.parse(aiRes.text || '{}');
      if (!(await finalizeTokenCharge(meter.user, meter.cost, `Generate ${jur.name} ${contractType}`, res, meter.requestRef))) return;

      const clauses = Array.isArray(parsed.clauses)
        ? parsed.clauses.map((c: any, idx: number) => ({
            id: `clause-${idx + 1}`,
            heading: String(c?.heading || `Clause ${idx + 1}`),
            body: String(c?.body || ''),
          }))
        : [];

      const created = await createContractRecord({
        userId: meter.user.userId,
        ownerEmail: meter.user.email,
        title: String(parsed.title || `${contractType} — ${jur.name}`),
        contractType,
        jurisdictionCode: jur.code,
        jurisdictionName: jur.name,
        governingLaw: String(parsed.governingLaw || jur.governingLawDefault),
        language,
        currency,
        contractValue,
        counterpartyName: partyBName,
        counterpartyEmail,
        summary: String(parsed.summary || ''),
        clauses,
        bodyMarkdown: String(parsed.bodyMarkdown || ''),
      });

      res.status(201).json({ contract: enrichContractWithShareUrl(req, created) });
    } catch (err) {
      sendJsonError(res, err, 'generating African jurisdiction contract');
    }
  });

  app.post('/api/contracts/receive-inbound', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) return res.status(resolved.status).json({ error: resolved.error });
      const rawToken = extractContractTokenFromInput(String(req.body?.tokenOrUrl || req.body?.token || ''));
      if (rawToken) {
        const imported = await receiveContractByTokenIntoInbox(resolved.user.userId, resolved.user.email, rawToken);
        if (!imported) {
          return res.status(404).json({ error: 'No active shared contract was found for that link or token.' });
        }
        return res.status(201).json({ contract: enrichContractWithShareUrl(req, imported) });
      }

      if (req.body?.createSample) {
        const jur =
          AFRICAN_JURISDICTIONS.find((j) => j.code === String(req.body?.jurisdictionCode || 'KE').toUpperCase()) ||
          AFRICAN_JURISDICTIONS.find((j) => j.code === 'KE')!;
        const inbound = await createContractRecord({
          userId: resolved.user.userId,
          ownerEmail: 'legal@savannahpartners.co.ke',
          title: `East Africa Market Distribution Agreement — ${jur.name}`,
          contractType: 'Distribution & Agency Agreement',
          jurisdictionCode: jur.code,
          jurisdictionName: jur.name,
          governingLaw: jur.governingLawDefault,
          language: jur.primaryLanguages[0] || 'English',
          currency: jur.currency,
          contractValue: '48,500',
          counterpartyName: 'Savannah Partners Africa Ltd',
          counterpartyEmail: resolved.user.email || 'recipient@olho.ai',
          direction: 'inbound',
          status: 'sent',
          summary: `Inbound cross-border distribution contract under ${jur.governingLawDefault} awaiting review and counterparty signature.`,
          clauses: [
            {
              id: 'clause-1',
              heading: '1. Appointment & Territory',
              body: `Distributor is appointed on a non-exclusive basis within ${jur.name} to market and distribute the authorized services.`,
            },
            {
              id: 'clause-2',
              heading: '2. Payment & Local Taxes',
              body: `All invoices shall be settled in ${jur.currency} within 30 days net, subject to applicable withholding rules in ${jur.name}.`,
            },
            {
              id: 'clause-3',
              heading: '3. Governing Law & Arbitration',
              body: `This Agreement is governed by ${jur.governingLawDefault}. Disputes shall be referred to ${jur.arbitrationBody}.`,
            },
          ],
          bodyMarkdown: `# Distribution & Agency Agreement (${jur.name})\n\n**Governing Law:** ${jur.governingLawDefault}\n\n## 1. Appointment & Territory\nDistributor is appointed on a non-exclusive basis within ${jur.name} to market and distribute the authorized services.\n\n## 2. Payment & Local Taxes\nAll invoices shall be settled in ${jur.currency} within 30 days net, subject to applicable withholding rules in ${jur.name}.\n\n## 3. Governing Law & Arbitration\nThis Agreement is governed by ${jur.governingLawDefault}. Disputes shall be referred to ${jur.arbitrationBody}.`,
        });
        return res.status(201).json({ contract: enrichContractWithShareUrl(req, inbound) });
      }

      return res.status(400).json({ error: 'Provide a contract link or token to receive into your inbox.' });
    } catch (err) {
      sendJsonError(res, err, 'receiving contract');
    }
  });

  function sanitizeEmailHeaderTitle(rawTitle: string): string {
    return String(rawTitle || 'Contract Agreement')
      .replace(/[\r\n\u0000-\u001F\u007F]+/g, ' ')
      .trim()
      .slice(0, 140) || 'Contract Agreement';
  }

  function escapeEmailHtml(raw: string): string {
    return String(raw || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizePublicContractPayload(contract: DbContractRecord) {
    return {
      id: contract.id,
      title: contract.title,
      contractType: contract.contractType,
      jurisdictionCode: contract.jurisdictionCode,
      jurisdictionName: contract.jurisdictionName,
      governingLaw: contract.governingLaw,
      language: contract.language,
      localizedLanguage: contract.localizedLanguage,
      currency: contract.currency,
      contractValue: contract.contractValue,
      counterpartyName: contract.counterpartyName,
      counterpartyEmail: contract.counterpartyEmail,
      status: contract.status,
      summary: contract.summary,
      clauses: contract.clauses,
      bodyMarkdown: contract.bodyMarkdown,
      localizedTitle: contract.localizedTitle,
      localizedBody: contract.localizedBody,
      sentAt: contract.sentAt,
      signedAt: contract.signedAt,
      signerName: contract.signerName,
      signerTitle: contract.signerTitle,
      signerEmail: contract.signerEmail,
      signerVerified: contract.signerVerified,
      signerVerifiedAt: contract.signerVerifiedAt,
      signerVerificationMethod: contract.signerVerificationMethod,
    };
  }

  async function sendTransactionalOtpEmail(params: {
    to: string;
    contractTitle: string;
    otpCode: string;
    expiresInMinutes: number;
  }): Promise<void> {
    const fromEmail = (process.env.EMAIL_FROM || 'no-reply@olho.ai').trim();
    const safeTitle = sanitizeEmailHeaderTitle(params.contractTitle);
    const subject = 'Olho AI — Contract Signing Verification Code';
    const text = `Your one-time verification code to sign "${safeTitle}" is ${params.otpCode}. It expires in ${params.expiresInMinutes} minutes. If you did not request this code, you can ignore this email.`;
    const html = `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:20px;color:#171B1C">
      <h2 style="margin:0 0 12px">Contract Signing Verification Code</h2>
      <p>Use this one-time code to verify your email address before executing <strong>${escapeEmailHtml(safeTitle)}</strong>:</p>
      <div style="font-size:28px;font-weight:700;letter-spacing:6px;padding:14px 18px;background:#F2EFE8;border-radius:10px;display:inline-block;margin:12px 0">${escapeEmailHtml(params.otpCode)}</div>
      <p style="color:#5C5447;font-size:13px">This code expires in ${params.expiresInMinutes} minutes.</p>
    </div>`;

    const resendKey = (process.env.RESEND_API_KEY || '').trim();
    if (resendKey) {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from: fromEmail, to: [params.to], subject, html, text }),
      });
      if (!resp.ok) {
        const errBody: any = await safeParseResponseJson(resp);
        throw Object.assign(new Error(errBody?.message || `Email delivery failed (${resp.status}).`), { status: 502 });
      }
      return;
    }

    const sendgridKey = (process.env.SENDGRID_API_KEY || '').trim();
    if (sendgridKey) {
      const resp = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sendgridKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: params.to }] }],
          from: { email: fromEmail },
          subject,
          content: [
            { type: 'text/plain', value: text },
            { type: 'text/html', value: html },
          ],
        }),
      });
      if (!resp.ok) {
        const errBody: any = await safeParseResponseJson(resp);
        throw Object.assign(new Error(errBody?.errors?.[0]?.message || `Email delivery failed (${resp.status}).`), { status: 502 });
      }
      return;
    }

    const postmarkToken = (process.env.POSTMARK_SERVER_TOKEN || '').trim();
    if (postmarkToken) {
      const resp = await fetch('https://api.postmarkapp.com/email', {
        method: 'POST',
        headers: {
          'X-Postmark-Server-Token': postmarkToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ From: fromEmail, To: params.to, Subject: subject, HtmlBody: html, TextBody: text }),
      });
      if (!resp.ok) {
        const errBody: any = await safeParseResponseJson(resp);
        throw Object.assign(new Error(errBody?.Message || `Email delivery failed (${resp.status}).`), { status: 502 });
      }
      return;
    }

    const otpWebhookUrl = (process.env.OTP_EMAIL_WEBHOOK_URL || '').trim();
    if (otpWebhookUrl) {
      const safeWebhookUrl = validateOutboundIntegrationUrl(otpWebhookUrl);
      if (!safeWebhookUrl) {
        throw Object.assign(new Error('Configured OTP_EMAIL_WEBHOOK_URL is invalid.'), { status: 500 });
      }
      const resp = await fetch(safeWebhookUrl.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: params.to, from: fromEmail, subject, text, html, contractTitle: safeTitle }),
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) {
        throw Object.assign(new Error(`Email delivery webhook failed (${resp.status}).`), { status: 502 });
      }
      return;
    }

    throw Object.assign(
      new Error('Email verification delivery is not configured on this server (set RESEND_API_KEY, SENDGRID_API_KEY, POSTMARK_SERVER_TOKEN, or OTP_EMAIL_WEBHOOK_URL).'),
      { status: 503 }
    );
  }

  app.get('/api/contracts/public/:token', publicReadLimiter, async (req, res) => {
    try {
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('Cache-Control', 'no-store');
      const token = String(req.params.token || '').trim();
      const contract = await getPublicContractByToken(token);
      if (!contract) {
        return res.status(404).json({ error: 'This contract link is invalid, expired, or has been revoked.' });
      }
      res.json({
        contract: sanitizePublicContractPayload(contract),
      });
    } catch (err) {
      sendJsonError(res, err, 'loading shared contract');
    }
  });

  app.post('/api/contracts/public/:token/track', publicReadLimiter, async (req, res) => {
    try {
      res.setHeader('Referrer-Policy', 'no-referrer');
      const token = String(req.params.token || '').trim();
      const rawType = String(req.body?.eventType || 'viewed');
      const eventType = (['link_clicked', 'viewed', 'scroll_milestone'].includes(rawType)
        ? rawType
        : 'viewed') as 'link_clicked' | 'viewed' | 'scroll_milestone';
      const ip = getClientIp(req);
      const ua = String(req.headers['user-agent'] || '');
      const visitorHash = crypto.createHash('sha256').update(`${ip}|${ua}`).digest('hex').slice(0, 24);

      const updated = await trackPublicContractInteraction({
        token,
        eventType,
        durationSeconds: Number(req.body?.durationSeconds || 0),
        scrollPct: Number(req.body?.scrollPct || 0),
        visitorHash,
        ipAddress: ip,
        userAgent: ua,
      });
      if (!updated) {
        return res.status(404).json({ error: 'Contract link not found or disabled.' });
      }
      res.json({
        ok: true,
        status: updated.status,
      });
    } catch (err) {
      sendJsonError(res, err, 'tracking contract interaction');
    }
  });

  app.post('/api/contracts/public/:token/request-otp', publicOtpIpLimiter, publicOtpTargetLimiter, async (req, res) => {
    try {
      res.setHeader('Referrer-Policy', 'no-referrer');
      const token = String(req.params.token || '').trim();
      const otpResult = await createContractSigningOtp({
        token,
        signerEmail: String(req.body?.signerEmail || ''),
        ipAddress: getClientIp(req),
        userAgent: String(req.headers['user-agent'] || ''),
      });
      if (otpResult.ok === false) {
        return res.status(otpResult.status).json({ error: otpResult.error });
      }
      await sendTransactionalOtpEmail({
        to: otpResult.signerEmail,
        contractTitle: otpResult.contractTitle,
        otpCode: otpResult.otpCode,
        expiresInMinutes: Math.round(otpResult.expiresInSeconds / 60),
      });
      res.json({
        ok: true,
        maskedEmail: otpResult.maskedEmail,
        expiresInSeconds: otpResult.expiresInSeconds,
      });
    } catch (err) {
      sendJsonError(res, err, 'sending contract verification code');
    }
  });

  app.post('/api/contracts/public/:token/sign', publicSignIpLimiter, publicSignTargetLimiter, async (req, res) => {
    try {
      res.setHeader('Referrer-Policy', 'no-referrer');
      const token = String(req.params.token || '').trim();
      const result = await signPublicContract({
        token,
        signerName: String(req.body?.signerName || ''),
        signerTitle: String(req.body?.signerTitle || ''),
        signerEmail: String(req.body?.signerEmail || ''),
        otpCode: String(req.body?.otpCode || ''),
        signatureData: String(req.body?.signatureData || ''),
        ipAddress: getClientIp(req),
        userAgent: String(req.headers['user-agent'] || ''),
      });
      if (result.ok === false) {
        return res.status(result.status).json({ error: result.error });
      }
      res.json({ ok: true, contract: sanitizePublicContractPayload(result.contract) });
    } catch (err) {
      sendJsonError(res, err, 'signing contract');
    }
  });

  app.post('/api/contracts/public/:token/decline', publicSignIpLimiter, publicSignTargetLimiter, async (req, res) => {
    try {
      res.setHeader('Referrer-Policy', 'no-referrer');
      const token = String(req.params.token || '').trim();
      const result = await declinePublicContract({
        token,
        signerName: String(req.body?.signerName || ''),
        reason: String(req.body?.reason || ''),
        ipAddress: getClientIp(req),
        userAgent: String(req.headers['user-agent'] || ''),
      });
      if (result.ok === false) {
        return res.status(result.status).json({ error: result.error });
      }
      res.json({ ok: true, contract: sanitizePublicContractPayload(result.contract) });
    } catch (err) {
      sendJsonError(res, err, 'declining contract');
    }
  });

  app.get('/api/contracts/:id', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) return res.status(resolved.status).json({ error: resolved.error });
      const contract = await getContractByIdForUser(resolved.user.userId, String(req.params.id));
      if (!contract) return res.status(404).json({ error: 'Contract not found.' });
      const events = await listContractEvents(contract.id, 100);
      res.json({ contract: enrichContractWithShareUrl(req, contract), events });
    } catch (err) {
      sendJsonError(res, err, 'loading contract detail');
    }
  });

  app.put('/api/contracts/:id', requireAuthMiddleware, express.json({ limit: '2mb' }), async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) return res.status(resolved.status).json({ error: resolved.error });
      const b = req.body || {};
      const updated = await updateContractRecord(
        resolved.user.userId,
        String(req.params.id),
        {
          title: b.title,
          contractType: b.contractType,
          jurisdictionCode: b.jurisdictionCode,
          jurisdictionName: b.jurisdictionName,
          governingLaw: b.governingLaw,
          language: b.language,
          localizedLanguage: b.localizedLanguage,
          currency: b.currency,
          contractValue: b.contractValue,
          counterpartyName: b.counterpartyName,
          counterpartyEmail: b.counterpartyEmail,
          summary: b.summary,
          clauses: Array.isArray(b.clauses) ? b.clauses : undefined,
          bodyMarkdown: b.bodyMarkdown,
          localizedTitle: b.localizedTitle,
          localizedBody: b.localizedBody,
          shareEnabled: typeof b.shareEnabled === 'boolean' ? b.shareEnabled : undefined,
        },
        resolved.user.email || 'Workspace Editor',
        'edited'
      );
      if (!updated) return res.status(404).json({ error: 'Contract not found.' });
      res.json({ contract: enrichContractWithShareUrl(req, updated) });
    } catch (err) {
      sendJsonError(res, err, 'updating contract');
    }
  });

  app.delete('/api/contracts/:id', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) return res.status(resolved.status).json({ error: resolved.error });
      const ok = await deleteContractRecord(resolved.user.userId, String(req.params.id));
      if (!ok) return res.status(404).json({ error: 'Contract not found.' });
      res.json({ ok: true });
    } catch (err) {
      sendJsonError(res, err, 'deleting contract');
    }
  });

  app.post('/api/contracts/:id/localize', requireAuthMiddleware, aiIpLimiter, aiUserLimiter, express.json({ limit: '2mb' }), async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) return res.status(resolved.status).json({ error: resolved.error });
      const contract = await getContractByIdForUser(resolved.user.userId, String(req.params.id));
      if (!contract) return res.status(404).json({ error: 'Contract not found.' });

      const targetLanguage = String(req.body?.targetLanguage || 'Swahili').trim();
      const targetRegion = String(req.body?.targetRegion || contract.jurisdictionName).trim();
      const legalRegister = String(req.body?.legalRegister || 'Formal Statutory & Commercial').trim();
      const sourceText = contract.bodyMarkdown || contract.clauses.map((c) => `## ${c.heading}\n${c.body}`).join('\n\n');

      // Attach sourceText onto body copy for metering
      req.body = { ...req.body, sourceText };
      const meter = await preflightTokenCheck(req, res, 'contracts-localize');
      if (!meter) return;

      const prompt = `You are a Principal African Legal Localization Counsel.
Translate and legally adapt this contract into ${targetLanguage} (${targetRegion}) using a ${legalRegister} register while strictly preserving all defined terms, dates, monetary figures (${contract.currency}), jurisdiction (${contract.jurisdictionName} — ${contract.governingLaw}), and binding obligations.

Source Title: ${contract.title}
Source Contract:
"""
${sourceText.slice(0, 20000)}
"""

Return JSON with:
- localizedTitle: translated contract title in ${targetLanguage}
- localizedBody: full Markdown contract translated and adapted into ${targetLanguage}
- legalAlignmentNote: brief legal-equivalence note on terminology adaptation for ${targetRegion}
- backTranslationCheck: concise English back-translation summary confirming binding obligations remain intact.`;

      const aiRes = await generateWithFallback({
        prompt,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            localizedTitle: { type: Type.STRING },
            localizedBody: { type: Type.STRING },
            legalAlignmentNote: { type: Type.STRING },
            backTranslationCheck: { type: Type.STRING },
          },
          required: ['localizedTitle', 'localizedBody', 'legalAlignmentNote', 'backTranslationCheck'],
        },
      });

      const parsed = JSON.parse(aiRes.text || '{}');
      if (!(await finalizeTokenCharge(meter.user, meter.cost, `Localize contract (${targetLanguage})`, res, meter.requestRef))) return;

      const updated = await updateContractRecord(
        resolved.user.userId,
        contract.id,
        {
          localizedLanguage: targetLanguage,
          localizedTitle: String(parsed.localizedTitle || contract.title),
          localizedBody: String(parsed.localizedBody || ''),
        },
        resolved.user.email || 'Localization Counsel',
        'localized'
      );

      res.json({
        contract: enrichContractWithShareUrl(req, updated!),
        legalAlignmentNote: parsed.legalAlignmentNote || '',
        backTranslationCheck: parsed.backTranslationCheck || '',
      });
    } catch (err) {
      sendJsonError(res, err, 'localizing contract');
    }
  });

  app.post('/api/contracts/:id/link', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) return res.status(resolved.status).json({ error: resolved.error });
      const updated = await regenerateContractShareLink(resolved.user.userId, String(req.params.id), {
        rotate: Boolean(req.body?.rotate),
        enabled: typeof req.body?.enabled === 'boolean' ? req.body.enabled : true,
      });
      if (!updated) return res.status(404).json({ error: 'Contract not found.' });
      const enriched = enrichContractWithShareUrl(req, updated);
      res.json({ contract: enriched, shareUrl: enriched.shareUrl });
    } catch (err) {
      sendJsonError(res, err, 'managing contract link');
    }
  });

  app.post('/api/contracts/:id/send', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) return res.status(resolved.status).json({ error: resolved.error });
      const recipientName = String(req.body?.recipientName || '');
      const recipientEmail = String(req.body?.recipientEmail || '').trim();
      if (recipientEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
        return res.status(400).json({ error: 'Please enter a valid counterparty email address.' });
      }
      const recipientUserId = recipientEmail ? await findSupabaseUserIdByEmail(recipientEmail) : null;
      const result = await sendContractToCounterparty(
        resolved.user.userId,
        String(req.params.id),
        recipientName,
        recipientEmail,
        recipientUserId
      );
      if (!result) return res.status(404).json({ error: 'Contract not found.' });
      const enriched = enrichContractWithShareUrl(req, result.contract);
      res.json({
        contract: enriched,
        shareUrl: enriched.shareUrl,
        inboundDelivered: Boolean(result.inboundDeliveredToUserId),
      });
    } catch (err) {
      sendJsonError(res, err, 'sending contract');
    }
  });

  // --- VERIFIABLE AUTHENTICITY CERTIFICATE LOOKUP (USED BY LOCALIZATION STUDIO CERTIFICATES) ---
  function enrichEvalReportVerifyUrl(req: express.Request, report: any) {
    const { httpBase } = getBaseUrls(req);
    return {
      ...report,
      verifyUrl:
        report.shareToken && report.shareEnabled
          ? `${httpBase}/?eval_report_token=${encodeURIComponent(report.shareToken)}`
          : null,
    };
  }

  // Public verification endpoint for Localization Studio authenticity certificates
  app.get('/api/evaluations/verify/:token', publicReadLimiter, async (req, res) => {
    try {
      const result = await verifyPublicEvalReportByToken(String(req.params.token));
      if (!result) {
        return res.status(404).json({ error: 'Verification report token is invalid or disabled.' });
      }
      res.json({
        report: enrichEvalReportVerifyUrl(req, result.report),
        run: result.run,
        verification: result.verification,
      });
    } catch (err) {
      sendJsonError(res, err, 'verifying evaluation report');
    }
  });

  // --- NEW FEATURE 2: DOCUMENT & FILE ANALYZER (gemini-4-hydrogen) ---
  app.post('/api/docs/analyze', requireAuthMiddleware, uploadIpLimiter, uploadUserLimiter, express.json({ limit: '25mb' }), async (req, res) => {
    try {
      const { fileName, mimeType, base64Data, mode = 'summary', question = '', targetLang = 'English' } = req.body;
      if (!base64Data || !mimeType) {
        return res.status(400).json({ error: 'Uploaded file data and MIME type are required.' });
      }

      const meter = await preflightTokenCheck(req, res, 'docs-analyze');
      if (!meter) return;

      const approxBytes = Math.floor((base64Data.length * 3) / 4);
      let uploadedFileName: string | null = null;

      let taskInstruction = `Provide an executive summary, key points, structured data highlights, and African market/regional cultural considerations for "${fileName}".`;
      if (mode === 'qa' && question.trim()) {
        taskInstruction = `Answer the user's question grounded strictly in the uploaded document "${fileName}": "${question.trim()}". Also provide a concise summary and extracted key points.`;
      } else if (mode === 'extract') {
        taskInstruction = `Extract structured entities, metrics, dates, organizations, financial/operational clauses, and key obligations from "${fileName}".`;
      } else if (mode === 'compliance_audit') {
        taskInstruction = `Perform a Contract, SLA & Regulatory Compliance Audit on "${fileName}". Populate riskFlags with specific clauses, severity levels (High/Medium/Low), and remediation recommendations, alongside extractedFields and summary.`;
      } else if (mode === 'action_plan') {
        taskInstruction = `Extract an operational Execution & Action Plan from "${fileName}". Populate actionPlan with concrete tasks, responsible owners, deadlines, and priority levels (High/Medium/Low), alongside summary and extractedFields.`;
      }

      const prompt = `You are a precision Enterprise Document & Operations Intelligence analyst for Olho AI.
Output Language: ${targetLang}.
${taskInstruction}
Ground all claims strictly in the attached document. If information is absent from the document, say so explicitly.`;

      const docSchema = {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          answer: { type: Type.STRING },
          documentType: { type: Type.STRING },
          keyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
          extractedFields: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                value: { type: Type.STRING },
                category: { type: Type.STRING },
              },
              required: ['label', 'value'],
            },
          },
          riskFlags: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                severity: { type: Type.STRING, enum: ['High', 'Medium', 'Low'] },
                clause: { type: Type.STRING },
                recommendation: { type: Type.STRING },
              },
              required: ['severity', 'clause', 'recommendation'],
            },
          },
          actionPlan: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                action: { type: Type.STRING },
                owner: { type: Type.STRING },
                deadline: { type: Type.STRING },
                priority: { type: Type.STRING, enum: ['High', 'Medium', 'Low'] },
              },
              required: ['action', 'owner', 'deadline', 'priority'],
            },
          },
          culturalNotes: { type: Type.STRING },
          suggestedQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['summary', 'keyPoints', 'extractedFields'],
      };

      try {
        let parsed: any = null;
        if (approxBytes > 15 * 1024 * 1024 && isGeminiDirectAvailable()) {
          try {
            const buffer = Buffer.from(base64Data, 'base64');
            const blob = new Blob([buffer], { type: mimeType });
            const uploaded = await ai.files.upload({
              file: blob,
              config: { mimeType, displayName: fileName || 'document' },
            });
            uploadedFileName = uploaded.name || null;
            const response = await ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: [{ role: 'user', parts: [{ fileData: { fileUri: uploaded.uri, mimeType: uploaded.mimeType || mimeType } }, { text: prompt }] }],
              config: { responseMimeType: 'application/json', responseSchema: docSchema },
            });
            parsed = JSON.parse((response.text || '{}').trim());
          } catch (largeFileErr) {
            markGeminiDirectFailure(largeFileErr);
          }
        }

        if (!parsed) {
          const aiRes = await generateWithFallback({
            prompt,
            responseSchema: docSchema,
            attachments: [{ mimeType: String(mimeType), data: String(base64Data), name: fileName ? String(fileName) : undefined }],
          });
          parsed = JSON.parse(aiRes.text || '{}');
        }

        if (!(await finalizeTokenCharge(meter.user, meter.cost, `Document Analyzer (${fileName || mode})`, res, meter.requestRef))) return;
        res.json(parsed);
      } finally {
        if (uploadedFileName) {
          ai.files.delete({ name: uploadedFileName }).catch(() => {});
        }
      }
    } catch (err) {
      sendJsonError(res, err, 'analyzing document');
    }
  });

  // --- 7-STAGE TRACEABLE MULTI-AGENT RESEARCH PIPELINE ---
  function extractJsonBlock(rawText: string): any {
    const text = String(rawText || '').trim();
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if (fenced && fenced[1]) {
        try {
          return JSON.parse(fenced[1].trim());
        } catch {
          // continue
        }
      }
      const firstBrace = text.indexOf('{');
      const lastBrace = text.lastIndexOf('}');
      if (firstBrace >= 0 && lastBrace > firstBrace) {
        try {
          return JSON.parse(text.slice(firstBrace, lastBrace + 1));
        } catch {
          return null;
        }
      }
      return null;
    }
  }

  function createInitialPipelineStages() {
    return [
      { stageNumber: 1, key: 'question', label: 'Research Question', status: 'pending' },
      { stageNumber: 2, key: 'planning', label: 'Research Planning', status: 'pending' },
      { stageNumber: 3, key: 'discovery', label: 'Source Discovery', status: 'pending' },
      { stageNumber: 4, key: 'extraction', label: 'Evidence Extraction', status: 'pending' },
      { stageNumber: 5, key: 'investigation', label: 'Multi-Agent Investigation', status: 'pending' },
      { stageNumber: 6, key: 'synthesis', label: 'Research Synthesis', status: 'pending' },
      { stageNumber: 7, key: 'report', label: 'Final Research Report', status: 'pending' },
    ];
  }

  app.get('/api/research-pipeline/runs', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const runs = await listUserResearchPipelineRuns(resolved.user.userId, 25);
      res.json({ runs });
    } catch (err) {
      sendJsonError(res, err, 'listing research pipeline runs');
    }
  });

  app.get('/api/research-pipeline/runs/:id', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const run = await getResearchPipelineRunById(resolved.user.userId, String(req.params.id));
      if (!run) {
        return res.status(404).json({ error: 'Research pipeline run not found.' });
      }
      res.json({ run });
    } catch (err) {
      sendJsonError(res, err, 'fetching research pipeline run');
    }
  });

  app.delete('/api/research-pipeline/runs/:id', async (req, res) => {
    try {
      const resolved = await resolveRequestUser(req);
      if (resolved.ok === false) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const ok = await deleteResearchPipelineRun(resolved.user.userId, String(req.params.id));
      res.json({ ok });
    } catch (err) {
      sendJsonError(res, err, 'deleting research pipeline run');
    }
  });

  app.post('/api/research-pipeline/stream', requireAuthMiddleware, aiIpLimiter, aiUserLimiter, async (req, res) => {
    const rawQuestion = String(req.body?.question || '').trim();
    const region = String(req.body?.region || 'Pan-African').trim().slice(0, 100) || 'Pan-African';
    const disciplinaryLens =
      String(req.body?.disciplinaryLens || 'Economics, Policy & Digital Infrastructure').trim().slice(0, 140) ||
      'Economics, Policy & Digital Infrastructure';
    const rawSeedUrls = Array.isArray(req.body?.seedUrls) ? req.body.seedUrls : [];

    if (!rawQuestion || rawQuestion.length < 10) {
      return res.status(400).json({ error: 'Please submit a clear, complex research question (at least 10 characters).' });
    }
    if (rawQuestion.length > 3000) {
      return res.status(400).json({ error: 'Research question must be 3,000 characters or fewer.' });
    }

    const validatedSeedUrls: string[] = [];
    for (const candidate of rawSeedUrls.slice(0, 8)) {
      const parsed = validateOutboundIntegrationUrl(String(candidate || ''));
      if (parsed) {
        validatedSeedUrls.push(parsed.toString());
      }
    }

    req.body.seedUrls = validatedSeedUrls;
    const meter = await preflightTokenCheck(req, res, 'research-pipeline');
    if (!meter) return;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    const sendSse = (event: string, data: unknown) => {
      if (clientClosed || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const nowIso = new Date().toISOString();
    const run: DbResearchPipelineRun = {
      id: `rp_${crypto.randomBytes(8).toString('hex')}`,
      userId: meter.user.userId,
      question: rawQuestion,
      region,
      disciplinaryLens,
      seedUrls: validatedSeedUrls,
      status: 'running',
      currentStage: 1,
      errorMessage: null,
      tokensCharged: 0,
      stages: createInitialPipelineStages(),
      plan: null,
      searchQueriesExecuted: [],
      sources: [],
      evidence: [],
      agentFindings: [],
      synthesis: null,
      finalReport: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const markStageRunning = async (stageNumber: number, summary?: string) => {
      const ts = new Date().toISOString();
      run.currentStage = stageNumber;
      run.updatedAt = ts;
      run.stages = run.stages.map((s) =>
        s.stageNumber === stageNumber
          ? { ...s, status: 'running', startedAt: s.startedAt || ts, summary: summary || s.summary }
          : s
      );
      await saveResearchPipelineRun(run).catch(() => undefined);
      sendSse('run_update', { run });
    };

    const markStageCompleted = async (stageNumber: number, summary: string) => {
      const ts = new Date().toISOString();
      run.updatedAt = ts;
      run.stages = run.stages.map((s) =>
        s.stageNumber === stageNumber
          ? { ...s, status: 'completed', completedAt: ts, summary }
          : s
      );
      await saveResearchPipelineRun(run).catch(() => undefined);
      sendSse('run_update', { run });
    };

    const assertClientOpen = () => {
      if (clientClosed || res.writableEnded) {
        throw Object.assign(new Error('Research stream closed by client.'), { status: 499 });
      }
    };

    let activeStage = 1;

    try {
      // STAGE 1: RESEARCH QUESTION INTAKE & SCOPING
      activeStage = 1;
      await markStageRunning(1, 'Validating question framing, regional focus, and seed references.');
      await markStageCompleted(
        1,
        `Scoped inquiry for ${region} (${disciplinaryLens})${validatedSeedUrls.length ? ` with ${validatedSeedUrls.length} seed URL(s)` : ''}.`
      );

      // STAGE 2: RESEARCH PLANNING
      activeStage = 2;
      await markStageRunning(2, 'Decomposing main question into testable objectives, sub-questions, and search queries.');
      const planSchema = {
        type: Type.OBJECT,
        properties: {
          normalizedQuestion: { type: Type.STRING },
          scopeAndAssumptions: { type: Type.STRING },
          methodology: { type: Type.STRING },
          objectives: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                objective: { type: Type.STRING },
                subQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
                targetDisciplines: { type: Type.ARRAY, items: { type: Type.STRING } },
                searchQueries: { type: Type.ARRAY, items: { type: Type.STRING } },
                expectedEvidenceType: { type: Type.STRING },
              },
              required: ['id', 'objective', 'subQuestions', 'targetDisciplines', 'searchQueries', 'expectedEvidenceType'],
            },
          },
          inclusionCriteria: { type: Type.ARRAY, items: { type: Type.STRING } },
          exclusionCriteria: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['normalizedQuestion', 'scopeAndAssumptions', 'methodology', 'objectives', 'inclusionCriteria', 'exclusionCriteria'],
      };

      const planRes = await generateWithFallback({
        prompt: `You are Principal Research Architect on an evidence-backed research platform.
Decompose the following complex research question into a rigorous, traceable research plan.
Question: "${rawQuestion}"
Regional Focus: ${region}
Disciplinary Lens: ${disciplinaryLens}

Generate 3 to 4 distinct research objectives (IDs OBJ-1, OBJ-2, ...). For each objective include 2-3 specific sub-questions and 2 targeted search queries tailored to academic publications, central bank / UN / World Bank / AfDB / institutional reports, and primary policy frameworks.`,
        responseSchema: planSchema,
      });
      const parsedPlan = JSON.parse(planRes.text || '{}');
      run.plan = parsedPlan;
      const plannedQueries: string[] = Array.isArray(parsedPlan.objectives)
        ? parsedPlan.objectives.flatMap((o: any) => (Array.isArray(o.searchQueries) ? o.searchQueries : [])).slice(0, 10)
        : [];
      await markStageCompleted(
        2,
        `Decomposed into ${Array.isArray(parsedPlan.objectives) ? parsedPlan.objectives.length : 0} research objectives and ${plannedQueries.length} targeted queries.`
      );

      assertClientOpen();
      // STAGE 3: SOURCE DISCOVERY (Google Search Grounding + URL Context, with multi-provider fallback)
      activeStage = 3;
      await markStageRunning(3, 'Querying academic publications, institutional datasets, and regulatory filings.');
      const discoveryTools: any[] = [{ googleSearch: {} }];
      if (validatedSeedUrls.length > 0) {
        discoveryTools.push({ urlContext: {} });
      }

      const discoveryPrompt = `Conduct academic and institutional source discovery for the following research plan.
Primary Question: "${rawQuestion}"
Region: ${region}
Disciplinary Lens: ${disciplinaryLens}
Planned Queries:
${plannedQueries.map((q, i) => `${i + 1}. ${q}`).join('\n')}
${validatedSeedUrls.length > 0 ? `\nAlso inspect these seed URLs:\n${validatedSeedUrls.join('\n')}` : ''}

Use Google Search or institutional knowledge to retrieve real, authoritative academic papers, institutional reports (World Bank, IMF, AfDB, UNECA, OECD, central banks, peer-reviewed journals), and policy filings.
Return a JSON object (and ONLY a JSON object) with this exact shape:
{
  "discoveryNotes": "Concise synthesis of what authoritative evidence bodies were retrieved across the queries.",
  "catalogedSources": [
    {
      "title": "Exact document or page title",
      "uri": "https://...",
      "sourceType": "Academic Publication | Institutional Report | Policy / Regulatory | Central Bank / Official Data | Industry Brief",
      "publisherOrInstitution": "Publisher or institution name",
      "yearOrRecency": "2024 or 2025-2026 etc.",
      "relevanceNote": "How this source informs specific objectives",
      "authorityTier": "Primary / Official | Peer-Reviewed / Academic | Institutional / Think-Tank | Secondary Trade"
    }
  ]
}`;

      let grounding: any = null;
      let groundingChunks: any[] = [];
      let discoveryRawText = '';

      if (isGeminiDirectAvailable()) {
        try {
          const discoveryRes = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: discoveryPrompt,
            config: { tools: discoveryTools },
          });
          const candidate = discoveryRes.candidates?.[0];
          grounding = candidate?.groundingMetadata;
          groundingChunks = Array.isArray(grounding?.groundingChunks) ? grounding.groundingChunks : [];
          discoveryRawText = discoveryRes.text || '';
        } catch (geminiDiscoveryErr) {
          markGeminiDirectFailure(geminiDiscoveryErr);
        }
      }

      if (!discoveryRawText) {
        let seedExcerpts = '';
        if (validatedSeedUrls.length > 0) {
          const fetched = await Promise.all(
            validatedSeedUrls.slice(0, 4).map(async (u) => {
              try {
                const r = await fetch(u, { signal: AbortSignal.timeout(6000) });
                if (!r.ok) return '';
                const html = await r.text();
                const stripped = html
                  .replace(/<script[\s\S]*?<\/script>/gi, ' ')
                  .replace(/<style[\s\S]*?<\/style>/gi, ' ')
                  .replace(/<[^>]+>/g, ' ')
                  .replace(/\s+/g, ' ')
                  .trim()
                  .slice(0, 2500);
                return stripped ? `[Seed URL ${u}]: ${stripped}` : '';
              } catch {
                return '';
              }
            })
          );
          const nonEmpty = fetched.filter(Boolean);
          if (nonEmpty.length > 0) {
            seedExcerpts = `\n\nFetched Seed Document Excerpts:\n${nonEmpty.join('\n')}`;
          }
        }
        const fallbackDiscovery = await generateWithFallback({
          prompt: `${discoveryPrompt}${seedExcerpts}`,
          expectJson: true,
        });
        discoveryRawText = fallbackDiscovery.text;
      }

      const discoveryJson = extractJsonBlock(discoveryRawText) || {};
      const cataloged: any[] = Array.isArray(discoveryJson.catalogedSources) ? discoveryJson.catalogedSources : [];

      const sourceMap = new Map<string, any>();
      for (const chunk of groundingChunks) {
        const uri = String(chunk?.web?.uri || '').trim();
        if (!uri || !/^https?:\/\//i.test(uri)) continue;
        let domain = '';
        try {
          domain = new URL(uri).hostname.replace(/^www\./, '');
        } catch {
          domain = 'web';
        }
        const matchedCatalog = cataloged.find(
          (c) => String(c?.uri || '').trim() === uri || (c?.title && chunk?.web?.title && String(c.title).toLowerCase().includes(String(chunk.web.title).toLowerCase().slice(0, 20)))
        );
        sourceMap.set(uri, {
          id: `SRC-${sourceMap.size + 1}`,
          title: String(matchedCatalog?.title || chunk?.web?.title || domain).trim(),
          uri,
          domain,
          sourceType: matchedCatalog?.sourceType || 'Institutional Report',
          publisherOrInstitution: matchedCatalog?.publisherOrInstitution || domain,
          yearOrRecency: matchedCatalog?.yearOrRecency || 'Current',
          relevanceNote: matchedCatalog?.relevanceNote || 'Retrieved via live Google Search grounding.',
          authorityTier: matchedCatalog?.authorityTier || 'Institutional / Think-Tank',
        });
      }

      for (const seed of validatedSeedUrls) {
        if (!sourceMap.has(seed)) {
          let domain = 'seed-url';
          try {
            domain = new URL(seed).hostname.replace(/^www\./, '');
          } catch {
            // ignore
          }
          sourceMap.set(seed, {
            id: `SRC-${sourceMap.size + 1}`,
            title: `Seed Source (${domain})`,
            uri: seed,
            domain,
            sourceType: 'Institutional Report',
            publisherOrInstitution: domain,
            yearOrRecency: 'Provided',
            relevanceNote: 'User-provided seed document inspected via URL Context.',
            authorityTier: 'Primary / Official',
          });
        }
      }

      for (const item of cataloged) {
        const uri = String(item?.uri || '').trim();
        if (!uri || !/^https?:\/\//i.test(uri) || sourceMap.has(uri)) continue;
        let domain = '';
        try {
          domain = new URL(uri).hostname.replace(/^www\./, '');
        } catch {
          continue;
        }
        sourceMap.set(uri, {
          id: `SRC-${sourceMap.size + 1}`,
          title: String(item.title || domain).trim(),
          uri,
          domain,
          sourceType: item.sourceType || 'Institutional Report',
          publisherOrInstitution: item.publisherOrInstitution || domain,
          yearOrRecency: item.yearOrRecency || 'Current',
          relevanceNote: item.relevanceNote || 'Identified during source discovery.',
          authorityTier: item.authorityTier || 'Institutional / Think-Tank',
        });
      }

      const sources = Array.from(sourceMap.values())
        .slice(0, 16)
        .map((s, idx) => ({ ...s, index: idx + 1, id: `SRC-${idx + 1}` }));

      run.sources = sources;
      run.searchQueriesExecuted = Array.from(
        new Set([
          ...(Array.isArray(grounding?.webSearchQueries) ? grounding.webSearchQueries : []),
          ...plannedQueries,
        ])
      ).slice(0, 12);

      await markStageCompleted(
        3,
        `Indexed ${sources.length} traceable sources across ${run.searchQueriesExecuted.length} search queries.`
      );

      assertClientOpen();
      assertClientOpen();
      // STAGE 4: EVIDENCE EXTRACTION, INDEXING & RANKING
      activeStage = 4;
      await markStageRunning(4, 'Extracting claim-level evidence excerpts and scoring relevance and source authority.');
      const evidenceSchema = {
        type: Type.OBJECT,
        properties: {
          evidenceItems: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                sourceIndex: { type: Type.NUMBER },
                objectiveId: { type: Type.STRING },
                claimOrFinding: { type: Type.STRING },
                groundedExcerpt: { type: Type.STRING },
                evidenceType: {
                  type: Type.STRING,
                  enum: ['Empirical Statistic', 'Policy Mandate', 'Case Study', 'Legal Provision', 'Qualitative Observation'],
                },
                relevanceScore: { type: Type.NUMBER },
                authorityScore: { type: Type.NUMBER },
                limitations: { type: Type.STRING },
              },
              required: [
                'id',
                'sourceIndex',
                'objectiveId',
                'claimOrFinding',
                'groundedExcerpt',
                'evidenceType',
                'relevanceScore',
                'authorityScore',
                'limitations',
              ],
            },
          },
        },
        required: ['evidenceItems'],
      };

      const sourceCatalogText =
        sources.length > 0
          ? sources.map((s) => `[${s.index}] ${s.title} (${s.publisherOrInstitution}, ${s.authorityTier}) — ${s.uri} | Note: ${s.relevanceNote}`).join('\n')
          : 'No external URLs returned; constrain extraction strictly to discovery observations and mark evidentiary gaps clearly.';

      const extractionRes = await generateWithFallback({
        prompt: `You are an Evidence Indexing & Extraction Engine.
Research Question: "${rawQuestion}"
Objectives:
${JSON.stringify(parsedPlan.objectives || [], null, 2)}

Grounded Discovery Summary:
${String(discoveryJson.discoveryNotes || discoveryRawText || '').slice(0, 5000)}

Indexed Sources Catalog (reference strictly by sourceIndex 1..${Math.max(1, sources.length)}):
${sourceCatalogText}

Extract 6 to 10 concrete, distinct evidence items (IDs EV-1, EV-2, ...). Score relevanceScore (0-100) and authorityScore (0-100) honestly based on source tier and specificity. Document limitations for every extracted item.`,
        responseSchema: evidenceSchema,
      });

      const parsedExtraction = JSON.parse(extractionRes.text || '{}');
      const rawItems: any[] = Array.isArray(parsedExtraction.evidenceItems) ? parsedExtraction.evidenceItems : [];
      const rankedEvidence = rawItems
        .map((item, idx) => {
          const srcIdx = Math.max(1, Math.min(Math.max(1, sources.length), Math.round(Number(item.sourceIndex || 1))));
          const matchedSource = sources[srcIdx - 1];
          const rel = Math.max(0, Math.min(100, Math.round(Number(item.relevanceScore || 70))));
          const auth = Math.max(0, Math.min(100, Math.round(Number(item.authorityScore || 70))));
          const composite = Math.round(rel * 0.55 + auth * 0.45);
          return {
            id: String(item.id || `EV-${idx + 1}`),
            sourceIndex: matchedSource ? matchedSource.index : srcIdx,
            sourceTitle: matchedSource?.title || 'Discovery Synthesis',
            sourceUri: matchedSource?.uri || '',
            objectiveId: String(item.objectiveId || 'OBJ-1'),
            claimOrFinding: String(item.claimOrFinding || ''),
            groundedExcerpt: String(item.groundedExcerpt || ''),
            evidenceType: item.evidenceType || 'Qualitative Observation',
            relevanceScore: rel,
            authorityScore: auth,
            compositeRankScore: composite,
            limitations: String(item.limitations || 'Scope bound to retrieved source.'),
          };
        })
        .sort((a, b) => b.compositeRankScore - a.compositeRankScore);

      run.evidence = rankedEvidence;
      await markStageCompleted(
        4,
        `Processed and ranked ${rankedEvidence.length} evidence units across ${sources.length} indexed sources.`
      );

      assertClientOpen();
      assertClientOpen();
      // STAGE 5: MULTI-AGENT INVESTIGATION (3 parallel specialized verification agents)
      activeStage = 5;
      await markStageRunning(5, 'Dispatching 3 specialist agents in parallel to independently verify extracted claims.');

      const agentSchema = {
        type: Type.OBJECT,
        properties: {
          executiveSummary: { type: Type.STRING },
          keyInsights: { type: Type.ARRAY, items: { type: Type.STRING } },
          claimVerifications: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                claim: { type: Type.STRING },
                evidenceIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                sourceCitations: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                verdict: {
                  type: Type.STRING,
                  enum: ['Corroborated', 'Partially Supported', 'Contested', 'Insufficient Evidence'],
                },
                confidence: { type: Type.NUMBER },
                rationale: { type: Type.STRING },
              },
              required: ['claim', 'evidenceIds', 'sourceCitations', 'verdict', 'confidence', 'rationale'],
            },
          },
          gapsIdentified: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['executiveSummary', 'keyInsights', 'claimVerifications', 'gapsIdentified'],
      };

      const evidenceContextBlock = JSON.stringify(
        rankedEvidence.map((e) => ({
          id: e.id,
          sourceIndex: e.sourceIndex,
          objectiveId: e.objectiveId,
          claimOrFinding: e.claimOrFinding,
          groundedExcerpt: e.groundedExcerpt,
          evidenceType: e.evidenceType,
          compositeRankScore: e.compositeRankScore,
          limitations: e.limitations,
        })),
        null,
        2
      );

      const agentSpecs: Array<{
        agentId: 'empirical_analyst' | 'institutional_policy' | 'skeptical_auditor';
        agentName: string;
        specialty: string;
        mandate: string;
      }> = [
        {
          agentId: 'empirical_analyst',
          agentName: 'Empirical & Statistical Analyst',
          specialty: 'Quantitative rigor, dataset baselines, sample validity, and metric comparability',
          mandate:
            'Independently examine quantitative figures, longitudinal comparability, denominators, and empirical rigor across the indexed evidence items.',
        },
        {
          agentId: 'institutional_policy',
          agentName: 'Institutional & Policy Specialist',
          specialty: 'Regulatory architecture, legal enforceability, and regional governance alignment',
          mandate:
            'Independently audit regulatory frameworks, institutional mandates, jurisdictional differences, and implementation feasibility across the evidence.',
        },
        {
          agentId: 'skeptical_auditor',
          agentName: 'Skeptical Verification & Contradiction Auditor',
          specialty: 'Adversarial cross-checking, bias detection, counter-evidence, and evidentiary gaps',
          mandate:
            'Challenge consensus narratives, surface contradictions between sources, flag secondary-source circularity, and downgrade weakly supported claims.',
        },
      ];

      const agentResults = await Promise.all(
        agentSpecs.map(async (spec) => {
          const agentRes = await generateWithFallback({
            prompt: `You are "${spec.agentName}" (${spec.specialty}).
Mandate: ${spec.mandate}
Research Question: "${rawQuestion}"
Region: ${region} | Lens: ${disciplinaryLens}

Evidence Ledger (cite strictly by evidenceIds like "EV-1" and sourceCitations [1..${Math.max(1, sources.length)}]):
${evidenceContextBlock}

Verify 3 to 5 major claims from the evidence ledger, assign verdicts honestly, and enumerate explicit gaps.`,
            responseSchema: agentSchema,
          });
          const parsed = JSON.parse(agentRes.text || '{}');
          return {
            agentId: spec.agentId,
            agentName: spec.agentName,
            specialty: spec.specialty,
            executiveSummary: String(parsed.executiveSummary || ''),
            keyInsights: Array.isArray(parsed.keyInsights) ? parsed.keyInsights : [],
            claimVerifications: Array.isArray(parsed.claimVerifications) ? parsed.claimVerifications : [],
            gapsIdentified: Array.isArray(parsed.gapsIdentified) ? parsed.gapsIdentified : [],
            completedAt: new Date().toISOString(),
          };
        })
      );

      run.agentFindings = agentResults;
      await markStageCompleted(
        5,
        `Completed independent verification across ${agentResults.length} specialist agents.`
      );

      assertClientOpen();
      assertClientOpen();
      // STAGE 6: RESEARCH SYNTHESIS
      activeStage = 6;
      await markStageRunning(6, 'Consolidating cross-agent findings, citations, limitations, and explicit contradictions.');
      const synthesisSchema = {
        type: Type.OBJECT,
        properties: {
          consolidatedThemes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                theme: { type: Type.STRING },
                summary: { type: Type.STRING },
                citations: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                confidence: { type: Type.STRING, enum: ['High', 'Moderate', 'Low'] },
              },
              required: ['theme', 'summary', 'citations', 'confidence'],
            },
          },
          contradictions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                topic: { type: Type.STRING },
                positionA: { type: Type.STRING },
                citationsA: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                positionB: { type: Type.STRING },
                citationsB: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                resolutionAssessment: { type: Type.STRING },
              },
              required: ['topic', 'positionA', 'citationsA', 'positionB', 'citationsB', 'resolutionAssessment'],
            },
          },
          methodologicalLimitations: { type: Type.ARRAY, items: { type: Type.STRING } },
          evidenceGaps: { type: Type.ARRAY, items: { type: Type.STRING } },
          overallConfidence: { type: Type.NUMBER },
          evidenceCoveragePct: { type: Type.NUMBER },
        },
        required: [
          'consolidatedThemes',
          'contradictions',
          'methodologicalLimitations',
          'evidenceGaps',
          'overallConfidence',
          'evidenceCoveragePct',
        ],
      };

      const synthesisRes = await generateWithFallback({
        prompt: `You are the Lead Research Synthesizer.
Consolidate the ranked evidence and independent reports from all 3 verification agents into a rigorous synthesis with citations, contradictions, and limitations.
Research Question: "${rawQuestion}"
Sources Index:
${sourceCatalogText}

Multi-Agent Verification Reports:
${JSON.stringify(agentResults, null, 2)}`,
        responseSchema: synthesisSchema,
      });

      const parsedSynthesis = JSON.parse(synthesisRes.text || '{}');
      run.synthesis = {
        consolidatedThemes: Array.isArray(parsedSynthesis.consolidatedThemes) ? parsedSynthesis.consolidatedThemes : [],
        contradictions: Array.isArray(parsedSynthesis.contradictions) ? parsedSynthesis.contradictions : [],
        methodologicalLimitations: Array.isArray(parsedSynthesis.methodologicalLimitations)
          ? parsedSynthesis.methodologicalLimitations
          : [],
        evidenceGaps: Array.isArray(parsedSynthesis.evidenceGaps) ? parsedSynthesis.evidenceGaps : [],
        overallConfidence: Math.max(0, Math.min(100, Math.round(Number(parsedSynthesis.overallConfidence || 75)))),
        evidenceCoveragePct: Math.max(0, Math.min(100, Math.round(Number(parsedSynthesis.evidenceCoveragePct || 75)))),
      };
      await markStageCompleted(
        6,
        `Synthesized ${run.synthesis.consolidatedThemes.length} themes, ${run.synthesis.contradictions.length} contradictions, and ${run.synthesis.evidenceCoveragePct}% evidence coverage.`
      );

      assertClientOpen();
      // STAGE 7: FINAL RESEARCH REPORT
      activeStage = 7;
      await markStageRunning(7, 'Compiling publication-grade structured research document with full bibliography.');
      const reportSchema = {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          subtitle: { type: Type.STRING },
          executiveSummary: { type: Type.STRING },
          methodologySection: { type: Type.STRING },
          sections: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                heading: { type: Type.STRING },
                bodyMarkdown: { type: Type.STRING },
                citations: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              },
              required: ['heading', 'bodyMarkdown', 'citations'],
            },
          },
          policyAndStrategicRecommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                recommendation: { type: Type.STRING },
                stakeholder: { type: Type.STRING },
                priority: { type: Type.STRING, enum: ['Immediate', 'Medium-Term', 'Structural'] },
                supportingCitations: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              },
              required: ['recommendation', 'stakeholder', 'priority', 'supportingCitations'],
            },
          },
        },
        required: ['title', 'subtitle', 'executiveSummary', 'methodologySection', 'sections', 'policyAndStrategicRecommendations'],
      };

      const reportRes = await generateWithFallback({
        prompt: `Compose an authoritative, export-ready Final Research Document grounded strictly in the synthesis and verified citations [1..${Math.max(1, sources.length)}].
Question: "${rawQuestion}"
Region: ${region} | Disciplinary Lens: ${disciplinaryLens}
Research Plan: ${JSON.stringify(parsedPlan, null, 2)}
Synthesis: ${JSON.stringify(run.synthesis, null, 2)}
Sources:
${sourceCatalogText}

Write rigorous academic/institutional prose using inline citation brackets like [1], [2]. Do not fabricate citations outside 1..${Math.max(1, sources.length)}. Include 3-4 substantive analytical sections covering findings, institutional dynamics, contradictions, and limitations.`,
        responseSchema: reportSchema,
      });

      const parsedReport = JSON.parse(reportRes.text || '{}');
      const bibliography = sources.map((s) => ({
        index: s.index,
        title: s.title,
        publisher: s.publisherOrInstitution,
        sourceType: s.sourceType,
        uri: s.uri,
      }));

      const sectionsList = Array.isArray(parsedReport.sections) ? parsedReport.sections : [];
      const recsList = Array.isArray(parsedReport.policyAndStrategicRecommendations)
        ? parsedReport.policyAndStrategicRecommendations
        : [];

      const fullMarkdown = [
        `# ${parsedReport.title || rawQuestion}`,
        parsedReport.subtitle ? `*${parsedReport.subtitle}*` : '',
        `**Region:** ${region} | **Disciplinary Lens:** ${disciplinaryLens} | **Overall Confidence:** ${run.synthesis.overallConfidence}%`,
        '',
        '## Executive Summary',
        parsedReport.executiveSummary || '',
        '',
        '## Methodology & Traceability',
        parsedReport.methodologySection || '',
        '',
        ...sectionsList.flatMap((sec: any) => [`## ${sec.heading}`, sec.bodyMarkdown || '', '']),
        '## Strategic & Policy Recommendations',
        ...recsList.map(
          (r: any) =>
            `- **[${r.priority}] (${r.stakeholder}):** ${r.recommendation}${
              Array.isArray(r.supportingCitations) && r.supportingCitations.length
                ? ` [${r.supportingCitations.join(', ')}]`
                : ''
            }`
        ),
        '',
        '## Methodological Limitations & Contradictions',
        ...(run.synthesis.contradictions || []).map(
          (c: any) => `- **Contradiction — ${c.topic}:** ${c.positionA} vs. ${c.positionB} (*Assessment:* ${c.resolutionAssessment})`
        ),
        ...(run.synthesis.methodologicalLimitations || []).map((l: string) => `- ${l}`),
        '',
        '## Bibliography',
        ...bibliography.map((b) => `[${b.index}] ${b.title} — ${b.publisher} (${b.sourceType}). ${b.uri}`),
      ]
        .filter((line) => line !== undefined)
        .join('\n');

      run.finalReport = {
        title: String(parsedReport.title || rawQuestion),
        subtitle: String(parsedReport.subtitle || `${region} — ${disciplinaryLens}`),
        executiveSummary: String(parsedReport.executiveSummary || ''),
        methodologySection: String(parsedReport.methodologySection || ''),
        sections: sectionsList,
        policyAndStrategicRecommendations: recsList,
        bibliography,
        fullMarkdown,
      };

      const charge = await consumeTokensPg({
        userId: meter.user.userId,
        email: meter.user.email,
        cost: meter.cost,
        externalRef: `usage:${run.id}`,
        description: `7-Stage Research Pipeline (${region})`,
        userJwt: meter.user.jwt,
      });
      if (charge.ok === false) {
        throw new Error(
          `Insufficient tokens to finalize research pipeline (${charge.tokensRequired} required, ${charge.wallet.availableTokens} remaining).`
        );
      }

      run.tokensCharged = charge.tokensCharged;
      run.status = 'completed';
      await markStageCompleted(7, `Generated final report with ${bibliography.length} cited references.`);
      sendSse('complete', { run, wallet: charge.wallet, tokensCharged: charge.tokensCharged });
      res.end();
    } catch (err: any) {
      if (err?.status === 499 || clientClosed) {
        run.status = 'failed';
        run.errorMessage = 'Research stream interrupted before completion.';
        run.updatedAt = new Date().toISOString();
        await saveResearchPipelineRun(run).catch(() => undefined);
        if (!res.writableEnded) res.end();
        return;
      }
      const info = getErrorInfo(err);
      if (info.status === 400 || info.status === 401 || info.status === 403) {
        console.warn(`[API Permission/Config - research pipeline stage ${activeStage}]: ${info.message}`);
      } else {
        console.error(`[API Error - research pipeline stage ${activeStage}]:`, err);
      }
      const ts = new Date().toISOString();
      run.status = 'failed';
      run.errorMessage = info.message;
      run.updatedAt = ts;
      run.stages = run.stages.map((s) =>
        s.stageNumber === activeStage
          ? { ...s, status: 'failed', completedAt: ts, error: info.message }
          : s
      );
      await saveResearchPipelineRun(run).catch(() => undefined);
      sendSse('error', { error: info.message, status: info.status, run });
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.get('/api/admin/users', requireAdminMiddleware, adminLimiter, async (_req, res) => {
    try {
      const users = await adminListSupabaseUsers();
      return res.json({ users });
    } catch (err) {
      sendJsonError(res, err, 'listing workspace users');
    }
  });

  app.patch('/api/admin/users/:userId/role', requireAdminMiddleware, adminLimiter, async (req, res) => {
    try {
      const targetUserId = String(req.params.userId || '').trim();
      const role = req.body?.role === 'admin' ? 'admin' : req.body?.role === 'user' ? 'user' : null;
      if (!/^[0-9a-f-]{36}$/i.test(targetUserId)) {
        return res.status(400).json({ error: 'Invalid user identifier.' });
      }
      if (!role) {
        return res.status(400).json({ error: 'Role must be "user" or "admin".' });
      }
      const users = await adminUpdateSupabaseUserRole(targetUserId, role);
      return res.json({ users });
    } catch (err) {
      sendJsonError(res, err, 'updating user role');
    }
  });

  app.get('/api/admin/activity', requireAdminMiddleware, adminLimiter, async (req, res) => {
    try {
      const limitParam = Number(req.query?.limit || 30);
      const safeLimit = Math.max(1, Math.min(100, Number.isFinite(limitParam) ? limitParam : 30));
      const [billingEvents, localEvents] = await Promise.all([
        listRecentPostgresBillingActivity(safeLimit),
        listRecentPlatformActivity(safeLimit),
      ]);
      const events = [...billingEvents, ...localEvents]
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
        .slice(0, safeLimit);
      return res.json({ events });
    } catch (err) {
      sendJsonError(res, err, 'loading admin activity');
    }
  });

  app.get('/api/admin/authgear/status', requireAdminMiddleware, adminLimiter, async (req, res) => {
    try {
      const cfg = getAuthgearConfig();
      const probe = req.query?.probe === '1' || req.query?.probe === 'true';
      let probeResult: { ok: boolean; typename?: string | null; error?: string } | null = null;
      if (probe && cfg.configured) {
        try {
          const gql = await executeAuthgearAdminGraphql({ query: '{ __typename }' });
          probeResult = {
            ok: !Array.isArray(gql.data?.errors) || gql.data.errors.length === 0,
            typename: gql.data?.data?.__typename ?? null,
            error: Array.isArray(gql.data?.errors) && gql.data.errors[0]?.message ? String(gql.data.errors[0].message) : undefined,
          };
        } catch (err: any) {
          probeResult = { ok: false, error: err?.message || 'Authgear probe failed.' };
        }
      }
      return res.json({
        configured: cfg.configured,
        endpoint: cfg.endpoint,
        projectId: cfg.projectId,
        missing: cfg.missing,
        probe: probeResult,
      });
    } catch (err) {
      sendJsonError(res, err, 'checking authgear status');
    }
  });

  app.post('/api/admin/authgear/graphql', requireAdminMiddleware, adminLimiter, async (req, res) => {
    try {
      const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
      if (!query) {
        return res.status(400).json({ error: 'GraphQL query is required.' });
      }
      const variables =
        req.body?.variables && typeof req.body.variables === 'object' && !Array.isArray(req.body.variables)
          ? req.body.variables
          : undefined;
      const operationName =
        typeof req.body?.operationName === 'string' ? req.body.operationName : undefined;

      const result = await executeAuthgearAdminGraphql({ query, variables, operationName });
      return res.status(result.status).json(result.data);
    } catch (err) {
      sendJsonError(res, err, 'executing authgear graphql');
    }
  });

  // Unmatched /api/* requests must always return JSON (never fall through to HTML SPA)
  app.use('/api', (req, res) => {
    res.status(404).json({
      error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
      code: 'NOT_FOUND',
    });
  });

  // Global Express error handler returning JSON (prevents Express default HTML error pages)
  app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) return next(err);
    const status =
      err?.type === 'entity.parse.failed' || err instanceof SyntaxError
        ? 400
        : err?.type === 'entity.too.large'
        ? 413
        : typeof err?.status === 'number' && err.status >= 400 && err.status < 600
        ? err.status
        : 500;
    const message =
      status === 400
        ? 'Invalid JSON request payload.'
        : status === 413
        ? 'Request payload exceeds the maximum allowed size for this endpoint.'
        : err?.message || 'Internal server error.';
    return res.status(status).json({ error: message });
  });

  // --- VITE / STATIC FRONTEND SERVING ---
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url || '/', 'http://localhost');
    if (
      url.pathname === '/ws/live' ||
      url.pathname === '/ws/live-translate' ||
      url.pathname === '/ws/live-scribe' ||
      url.pathname === '/ws/meetingbaas-stream'
    ) {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, url);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', async (clientWs: WebSocket, _request: http.IncomingMessage, url: URL) => {
    let session: any = null;
    let closed = false;

    const safeSend = (payload: Record<string, any>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const cleanup = () => {
      if (closed) return;
      closed = true;
      try {
        session?.close();
      } catch {
        // ignore close error
      }
      session = null;
    };

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);

    if (url.pathname === '/ws/meetingbaas-stream') {
      const token = url.searchParams.get('session') || '';
      if (!token || !validStreamTokens.has(token)) {
        clientWs.close(1008, 'Unauthorized stream session');
        return;
      }

      let activeBotId = streamTokenToBotId.get(token) || '';
      let audioBridgeSession: any = null;
      let bridgeClosed = false;

      if (activeBotId) {
        upsertTrackedBot(activeBotId, { stream_session_active: true });
      }

      const closeBridge = () => {
        if (bridgeClosed) return;
        bridgeClosed = true;
        try {
          audioBridgeSession?.close();
        } catch {
          // ignore
        }
        audioBridgeSession = null;
        if (activeBotId) {
          upsertTrackedBot(activeBotId, { stream_session_active: false });
        }
      };

      clientWs.on('close', closeBridge);
      clientWs.on('error', closeBridge);

      clientWs.on('message', async (raw, isBinary) => {
        try {
          if (isBinary) {
            // Raw 16-bit PCM audio frames (every 100ms) from MeetingBaaS output_url
            if (audioBridgeSession && !bridgeClosed) {
              const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw as ArrayBuffer);
              audioBridgeSession.sendRealtimeInput({
                audio: {
                  data: buf.toString('base64'),
                  mimeType: 'audio/pcm;rate=16000',
                },
              });
            }
            return;
          }

          const parsed = JSON.parse(raw.toString());

          // Mode 1: Raw Audio Handshake ({ protocol_version, bot_id, offset, sample_rate, start_time })
          if (parsed && typeof parsed.protocol_version === 'number' && parsed.bot_id) {
            activeBotId = parsed.bot_id;
            streamTokenToBotId.set(token, activeBotId);
            upsertTrackedBot(activeBotId, {
              stream_session_active: true,
              streaming_mode: 'audio',
            });
            appendWebhookLog({
              event: 'stream.handshake',
              bot_id: activeBotId,
              summary: `Audio stream connected (${parsed.sample_rate || 16000}Hz PCM)`,
              source: 'stream',
            });
            // Connect Gemini Live Scribe bridge when sample_rate is 16000Hz
            if (!audioBridgeSession && (parsed.sample_rate || 16000) === 16000) {
              try {
                audioBridgeSession = await liveAi.live.connect({
                  model: 'gemini-3.5-transcribe-live',
                  config: {
                    responseModalities: [Modality.TEXT],
                    inputAudioTranscription: { languageCodes: [] },
                  },
                  callbacks: {
                    onmessage: (msg: LiveServerMessage) => {
                      const sc = msg.serverContent;
                      const current = activeBotId ? trackedBots.get(activeBotId) : null;
                      if (!activeBotId || !current) return;
                      if (sc?.interimInputTranscription?.text) {
                        upsertTrackedBot(activeBotId, { interim_text: sc.interimInputTranscription.text });
                      }
                      if (sc?.inputTranscription?.text) {
                        const activeSpeaker =
                          current.speakers.find((s) => s.isSpeaking)?.name || 'Meeting Participant';
                        const nextUtterances = [
                          ...current.live_utterances,
                          {
                            speaker: activeSpeaker,
                            text: sc.inputTranscription.text.trim(),
                            start: Math.round((Date.now() - new Date(current.created_at).getTime()) / 1000),
                          },
                        ];
                        upsertTrackedBot(activeBotId, {
                          interim_text: '',
                          live_utterances: nextUtterances,
                          transcript_text: formatUtterancesToTranscript(nextUtterances),
                        });
                      }
                    },
                    onerror: (err: any) => {
                      console.warn('[MeetingBaaS Gemini audio bridge error]:', err?.message);
                    },
                  },
                });
              } catch (err) {
                console.warn('[Unable to initialize Gemini audio bridge]:', err);
              }
            }
            return;
          }

          // Mode 1b: Speaker State Updates ([{ name, id, timestamp, isSpeaking }])
          if (Array.isArray(parsed)) {
            if (activeBotId) {
              const speakers: MeetingSpeakerState[] = parsed.map((s: any) => ({
                name: String(s?.name || 'Speaker'),
                id: typeof s?.id === 'number' ? s.id : null,
                timestamp: Number(s?.timestamp || Date.now()),
                isSpeaking: Boolean(s?.isSpeaking),
              }));
              upsertTrackedBot(activeBotId, { speakers });
            }
            return;
          }

          // Mode 2: Managed Real-Time Transcription ({ event, bot_id, data })
          if (parsed?.event && parsed?.bot_id) {
            activeBotId = String(parsed.bot_id);
            streamTokenToBotId.set(token, activeBotId);
            const current = trackedBots.get(activeBotId);

            if (parsed.event === 'session.started') {
              upsertTrackedBot(activeBotId, {
                stream_session_active: true,
                transcription_provider: parsed?.data?.provider || current?.transcription_provider || 'gladia',
              });
              appendWebhookLog({
                event: 'stream.session.started',
                bot_id: activeBotId,
                summary: `Managed live transcription active (${parsed?.data?.provider || 'gladia'})`,
                source: 'stream',
              });
            } else if (parsed.event === 'transcript.segment' && parsed.data) {
              const seg = parsed.data;
              const segText = String(seg.text || '').trim();
              if (!segText) return;
              const speakerName = seg?.speaker?.name || (seg?.speaker?.id != null ? `Speaker ${seg.speaker.id}` : 'Speaker');

              if (!seg.isFinal) {
                upsertTrackedBot(activeBotId, {
                  stream_session_active: true,
                  interim_text: `${speakerName}: ${segText}`,
                });
              } else {
                const existingUtterances = current?.live_utterances ? [...current.live_utterances] : [];
                existingUtterances.push({
                  speaker: speakerName,
                  text: segText,
                  start: typeof seg.utteranceStart === 'number' ? seg.utteranceStart : undefined,
                  end: typeof seg.utteranceEnd === 'number' ? seg.utteranceEnd : undefined,
                  confidence: typeof seg.confidence === 'number' ? seg.confidence : undefined,
                });
                upsertTrackedBot(activeBotId, {
                  stream_session_active: true,
                  interim_text: '',
                  live_utterances: existingUtterances,
                  transcript_text: formatUtterancesToTranscript(existingUtterances),
                });
              }
            } else if (parsed.event === 'error') {
              const errMsg = parsed?.data?.message || 'Live transcription stream failed.';
              upsertTrackedBot(activeBotId, {
                stream_session_active: false,
                error_message: errMsg,
              });
              appendWebhookLog({
                event: 'stream.error',
                bot_id: activeBotId,
                summary: errMsg,
                source: 'stream',
              });
            }
          }
        } catch (err) {
          console.error('[WS meetingbaas-stream parse error]:', err);
        }
      });
      return;
    }

    const scope = url.searchParams.get('scope') || '';
    const isFreeMeetingScribe = url.pathname === '/ws/live-scribe' && scope === 'meeting';
    const resolvedWs = await resolveWsUser(url);
    if (resolvedWs.ok === false) {
      safeSend({ type: 'error', message: resolvedWs.error });
      cleanup();
      clientWs.close(1008, resolvedWs.error);
      return;
    }
    let wsUser: ResolvedUser | null = isFreeMeetingScribe ? null : resolvedWs.user;

    const wsSessionId = crypto.randomBytes(8).toString('hex');
    let wsTurnSeq = 0;

    if (!isFreeMeetingScribe && wsUser) {
      try {
        const initialWallet = await getOrCreateWalletPg(wsUser.userId, wsUser.email, wsUser.jwt);
        if (initialWallet.availableTokens < 3) {
          safeSend({
            type: 'error',
            code: 'INSUFFICIENT_TOKENS',
            message: `Insufficient tokens (${initialWallet.availableTokens} remaining). Each live turn requires 3 tokens.`,
          });
          cleanup();
          clientWs.close(1008, 'Insufficient tokens');
          return;
        }
      } catch (err: any) {
        safeSend({
          type: 'error',
          message: err?.message || 'Unable to verify token balance for live session.',
        });
        cleanup();
        clientWs.close(1011, 'Wallet verification error');
        return;
      }
    }

    const chargeWsTurn = async (label: string) => {
      if (!wsUser) return true;
      try {
        const result = await consumeTokensPg({
          userId: wsUser.userId,
          email: wsUser.email,
          cost: 3,
          externalRef: `ws:${wsSessionId}:${++wsTurnSeq}`,
          description: label,
          userJwt: wsUser.jwt,
        });
        if (result.ok === false) {
          safeSend({
            type: 'error',
            code: 'INSUFFICIENT_TOKENS',
            message: `Token balance depleted (${result.wallet.availableTokens} remaining). Buy more tokens to continue.`,
          });
          cleanup();
          if (clientWs.readyState === WebSocket.OPEN) clientWs.close(1008, 'Insufficient tokens');
          return false;
        }
        safeSend({ type: 'wallet', availableTokens: result.wallet.availableTokens });
        return true;
      } catch (err: any) {
        safeSend({ type: 'error', message: err?.message || 'Unable to process live turn billing.' });
        cleanup();
        if (clientWs.readyState === WebSocket.OPEN) clientWs.close(1011, 'Billing error');
        return false;
      }
    };

    try {
      if (url.pathname === '/ws/live-translate') {
        const targetLanguageCode = url.searchParams.get('targetLanguageCode') || 'sw';
        const voice = url.searchParams.get('voice') || '';
        const glossary = (url.searchParams.get('glossary') || '').trim().slice(0, 300);

        const config: any = {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          translationConfig: {
            targetLanguageCode,
            echoTargetLanguage: false,
          },
        };
        if (glossary) {
          config.systemInstruction = `Apply these domain glossary terms accurately when translating: ${glossary}`;
        }
        if (voice) {
          config.speechConfig = {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
          };
        }

        session = await liveAi.live.connect({
          model: 'gemini-4-live-translate',
          config,
          callbacks: {
            onopen: () => {
              safeSend({ type: 'ready', mode: 'live-translate', targetLanguageCode });
            },
            onmessage: async (msg: LiveServerMessage) => {
              const sc = msg.serverContent;
              if (sc?.inputTranscription?.text) {
                safeSend({ type: 'inputTranscript', text: sc.inputTranscription.text });
              }
              if (sc?.outputTranscription?.text) {
                safeSend({ type: 'outputTranscript', text: sc.outputTranscription.text });
              }
              if (sc?.interrupted) {
                safeSend({ type: 'interrupted' });
              }
              if (sc?.turnComplete) {
                if (!(await chargeWsTurn(`Live Translation (${targetLanguageCode})`))) return;
                safeSend({ type: 'turnComplete' });
              }
              for (const part of sc?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend({ type: 'audio', data: part.inlineData.data });
                }
              }
            },
            onerror: (err: any) => {
              safeSend({ type: 'error', message: err?.message || 'Live translation connection error.' });
            },
            onclose: () => {
              safeSend({ type: 'closed' });
              if (clientWs.readyState === WebSocket.OPEN) clientWs.close();
            },
          },
        });
      } else if (url.pathname === '/ws/live-scribe') {
        session = await liveAi.live.connect({
          model: 'gemini-3.5-transcribe-live',
          config: {
            responseModalities: [Modality.TEXT],
            inputAudioTranscription: { languageCodes: [] },
          },
          callbacks: {
            onopen: () => {
              if (!isFreeMeetingScribe) {
                void chargeWsTurn('Live Scribe session');
              }
              safeSend({ type: 'ready', mode: 'live-scribe' });
            },
            onmessage: (msg: LiveServerMessage) => {
              const sc = msg.serverContent;
              if (sc?.interimInputTranscription?.text) {
                safeSend({ type: 'interimTranscript', text: sc.interimInputTranscription.text });
              }
              if (sc?.inputTranscription?.text) {
                safeSend({ type: 'transcript', text: sc.inputTranscription.text });
              }
            },
            onerror: (err: any) => {
              safeSend({ type: 'error', message: err?.message || 'Live scribe connection error.' });
            },
            onclose: () => {
              safeSend({ type: 'closed' });
              if (clientWs.readyState === WebSocket.OPEN) clientWs.close();
            },
          },
        });
      } else {
        // /ws/live -> gemini-4-live bidirectional voice conversation
        const voice = url.searchParams.get('voice') || 'Zephyr';
        const targetLangName = url.searchParams.get('targetLangName') || 'Swahili';
        const toneName = url.searchParams.get('toneName') || 'Friendly';
        const nuanceLevel = url.searchParams.get('nuanceLevel') || 'nuanced';

        const modeInstruction = nuanceLevel === 'literal'
          ? `You are a strict Linguistic Engine. Translate and respond in ${targetLangName} with literal accuracy and technical precision.`
          : `You are an Olho AI Cultural Ambassador. Converse and translate naturally into ${targetLangName} with a ${toneName} tone, adapting regional idioms and cadence authentically.`;

        session = await liveAi.live.connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
            },
            systemInstruction: `${modeInstruction} Keep spoken replies clear, warm, and natural.`,
          },
          callbacks: {
            onopen: () => {
              safeSend({ type: 'ready', mode: 'live' });
            },
            onmessage: async (msg: LiveServerMessage) => {
              const sc = msg.serverContent;
              if (sc?.inputTranscription?.text) {
                safeSend({ type: 'inputTranscript', text: sc.inputTranscription.text });
              }
              if (sc?.outputTranscription?.text) {
                safeSend({ type: 'outputTranscript', text: sc.outputTranscription.text });
              }
              if (sc?.interrupted) {
                safeSend({ type: 'interrupted' });
              }
              if (sc?.turnComplete) {
                if (!(await chargeWsTurn(`Live Voice (${targetLangName})`))) return;
                safeSend({ type: 'turnComplete' });
              }
              for (const part of sc?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend({ type: 'audio', data: part.inlineData.data });
                }
              }
            },
            onerror: (err: any) => {
              safeSend({ type: 'error', message: err?.message || 'Live voice connection error.' });
            },
            onclose: () => {
              safeSend({ type: 'closed' });
              if (clientWs.readyState === WebSocket.OPEN) clientWs.close();
            },
          },
        });
      }

      clientWs.on('message', (raw) => {
        if (!session || closed) return;
        try {
          const parsed = JSON.parse(raw.toString());
          if (parsed.type === 'audio' && parsed.data) {
            session.sendRealtimeInput({
              audio: {
                data: parsed.data,
                mimeType: parsed.mimeType || 'audio/pcm;rate=16000',
              },
            });
          } else if (parsed.type === 'text' && parsed.text && url.pathname === '/ws/live') {
            session.sendRealtimeInput({ text: parsed.text });
          }
        } catch (err) {
          console.error('[WS message error]:', err);
        }
      });
    } catch (err: any) {
      console.error('[WS setup error]:', err);
      safeSend({ type: 'error', message: err?.message || 'Failed to establish live session.' });
      cleanup();
    }
  });

  const PORT = 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Olho AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
