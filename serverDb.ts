import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, '.data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'olho.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS app_secrets (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS meeting_bots (
    bot_id TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS meeting_webhook_logs (
    id TEXT PRIMARY KEY,
    received_at TEXT NOT NULL,
    payload TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS processed_webhook_ids (
    idempotency_key TEXT PRIMARY KEY,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_token_accounts (
    user_id TEXT PRIMARY KEY,
    email TEXT,
    plan TEXT NOT NULL DEFAULT 'Free',
    monthly_free_remaining INTEGER NOT NULL DEFAULT 1000,
    monthly_period TEXT NOT NULL,
    purchased_tokens INTEGER NOT NULL DEFAULT 0,
    total_tokens_consumed INTEGER NOT NULL DEFAULT 0,
    total_requests INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS token_transactions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    tokens_delta INTEGER NOT NULL,
    amount_usd_cents INTEGER NOT NULL DEFAULT 0,
    provider TEXT NOT NULL DEFAULT 'system',
    external_ref TEXT UNIQUE,
    description TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

export const FREE_MONTHLY_TOKENS = 1000;
export const TOKENS_PER_PACK = 100;
export const PACK_PRICE_USD_CENTS = 89;

export interface WalletSnapshot {
  userId: string;
  email: string | null;
  plan: string;
  monthlyFreeAllowance: number;
  monthlyFreeRemaining: number;
  monthlyPeriod: string;
  purchasedTokens: number;
  availableTokens: number;
  totalTokensConsumed: number;
  totalRequests: number;
  updatedAt: string;
}

export interface TokenTransactionRecord {
  id: string;
  userId: string;
  kind: 'monthly_grant' | 'usage' | 'topup';
  tokensDelta: number;
  amountUsdCents: number;
  provider: string;
  externalRef: string | null;
  description: string;
  createdAt: string;
}

function getCurrentMonthPeriod(): string {
  return new Date().toISOString().slice(0, 7);
}

// --- Persistent Secrets (survives restarts when env var isn't explicitly provided) ---
export function getOrCreatePersistentSecret(key: string, envValue?: string): string {
  const fromEnv = (envValue || '').trim();
  if (fromEnv) return fromEnv;

  const existing = db.prepare('SELECT value FROM app_secrets WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  if (existing?.value) {
    return existing.value;
  }

  const generated = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT OR IGNORE INTO app_secrets (key, value, updated_at) VALUES (?, ?, ?)').run(
    key,
    generated,
    new Date().toISOString()
  );
  const resolved = db.prepare('SELECT value FROM app_secrets WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return resolved?.value || generated;
}

// --- Persistent MeetingBaaS Bots, Logs & Idempotency ---
export function loadPersistedBots<T>(): T[] {
  const rows = db
    .prepare('SELECT payload FROM meeting_bots ORDER BY updated_at DESC LIMIT 200')
    .all() as { payload: string }[];
  const out: T[] = [];
  for (const r of rows) {
    try {
      out.push(JSON.parse(r.payload) as T);
    } catch {
      // ignore corrupted row
    }
  }
  return out;
}

export function persistTrackedBot(botId: string, payload: unknown, updatedAt: string): void {
  db.prepare(
    `INSERT INTO meeting_bots (bot_id, payload, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(bot_id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at`
  ).run(botId, JSON.stringify(payload), updatedAt);
}

export function loadPersistedWebhookLogs<T>(limit = 80): T[] {
  const rows = db
    .prepare('SELECT payload FROM meeting_webhook_logs ORDER BY received_at DESC LIMIT ?')
    .all(limit) as { payload: string }[];
  const out: T[] = [];
  for (const r of rows) {
    try {
      out.push(JSON.parse(r.payload) as T);
    } catch {
      // ignore
    }
  }
  return out;
}

export function persistWebhookLog(id: string, receivedAt: string, payload: unknown): void {
  db.prepare(
    `INSERT OR REPLACE INTO meeting_webhook_logs (id, received_at, payload) VALUES (?, ?, ?)`
  ).run(id, receivedAt, JSON.stringify(payload));
  db.prepare(
    `DELETE FROM meeting_webhook_logs WHERE id NOT IN (
       SELECT id FROM meeting_webhook_logs ORDER BY received_at DESC LIMIT 250
     )`
  ).run();
}

export function isWebhookIdProcessed(idempotencyKey: string): boolean {
  const row = db
    .prepare('SELECT idempotency_key FROM processed_webhook_ids WHERE idempotency_key = ?')
    .get(idempotencyKey);
  return Boolean(row);
}

export function markWebhookIdProcessed(idempotencyKey: string): void {
  db.prepare('INSERT OR IGNORE INTO processed_webhook_ids (idempotency_key, created_at) VALUES (?, ?)').run(
    idempotencyKey,
    new Date().toISOString()
  );
}

// --- Token Wallet & Consumption Ledger ---
function mapWalletRow(row: any): WalletSnapshot {
  const monthlyFreeRemaining = Number(row.monthly_free_remaining || 0);
  const purchasedTokens = Number(row.purchased_tokens || 0);
  return {
    userId: String(row.user_id),
    email: row.email ? String(row.email) : null,
    plan: String(row.plan || 'Free'),
    monthlyFreeAllowance: FREE_MONTHLY_TOKENS,
    monthlyFreeRemaining,
    monthlyPeriod: String(row.monthly_period),
    purchasedTokens,
    availableTokens: monthlyFreeRemaining + purchasedTokens,
    totalTokensConsumed: Number(row.total_tokens_consumed || 0),
    totalRequests: Number(row.total_requests || 0),
    updatedAt: String(row.updated_at),
  };
}

export function getOrCreateWallet(userId: string, email?: string | null): WalletSnapshot {
  const safeUserId = String(userId || '').trim();
  const period = getCurrentMonthPeriod();
  const nowIso = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    let row = db.prepare('SELECT * FROM user_token_accounts WHERE user_id = ?').get(safeUserId) as any;

    if (!row) {
      db.prepare(
        `INSERT INTO user_token_accounts
         (user_id, email, plan, monthly_free_remaining, monthly_period, purchased_tokens, total_tokens_consumed, total_requests, updated_at)
         VALUES (?, ?, 'Free', ?, ?, 0, 0, 0, ?)`
      ).run(safeUserId, email || null, FREE_MONTHLY_TOKENS, period, nowIso);

      db.prepare(
        `INSERT INTO token_transactions (id, user_id, kind, tokens_delta, amount_usd_cents, provider, external_ref, description, created_at)
         VALUES (?, ?, 'monthly_grant', ?, 0, 'system', NULL, ?, ?)`
      ).run(crypto.randomUUID(), safeUserId, FREE_MONTHLY_TOKENS, `Monthly free grant (${period})`, nowIso);

      row = db.prepare('SELECT * FROM user_token_accounts WHERE user_id = ?').get(safeUserId);
    } else if (row.monthly_period !== period) {
      db.prepare(
        `UPDATE user_token_accounts
         SET monthly_free_remaining = ?, monthly_period = ?, email = COALESCE(?, email), updated_at = ?
         WHERE user_id = ?`
      ).run(FREE_MONTHLY_TOKENS, period, email || null, nowIso, safeUserId);

      db.prepare(
        `INSERT INTO token_transactions (id, user_id, kind, tokens_delta, amount_usd_cents, provider, external_ref, description, created_at)
         VALUES (?, ?, 'monthly_grant', ?, 0, 'system', NULL, ?, ?)`
      ).run(crypto.randomUUID(), safeUserId, FREE_MONTHLY_TOKENS, `Monthly free allowance refresh (${period})`, nowIso);

      row = db.prepare('SELECT * FROM user_token_accounts WHERE user_id = ?').get(safeUserId);
    } else if (email && row.email !== email) {
      db.prepare('UPDATE user_token_accounts SET email = ?, updated_at = ? WHERE user_id = ?').run(
        email,
        nowIso,
        safeUserId
      );
      row = db.prepare('SELECT * FROM user_token_accounts WHERE user_id = ?').get(safeUserId);
    }

    db.exec('COMMIT');
    return mapWalletRow(row);
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {}
    throw err;
  }
}

export function consumeTokens(
  userId: string,
  email: string | null | undefined,
  cost: number,
  description: string
): { ok: true; tokensCharged: number; wallet: WalletSnapshot } | { ok: false; tokensRequired: number; wallet: WalletSnapshot } {
  const safeCost = Math.max(3, Math.ceil(cost));
  const wallet = getOrCreateWallet(userId, email);
  const nowIso = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db.prepare('SELECT * FROM user_token_accounts WHERE user_id = ?').get(wallet.userId) as any;
    const freeRem = Number(row.monthly_free_remaining || 0);
    const purchased = Number(row.purchased_tokens || 0);
    const available = freeRem + purchased;

    if (available < safeCost) {
      db.exec('ROLLBACK');
      return {
        ok: false,
        tokensRequired: safeCost,
        wallet: mapWalletRow(row),
      };
    }

    const deductFromFree = Math.min(freeRem, safeCost);
    const deductFromPurchased = safeCost - deductFromFree;

    const nextFree = freeRem - deductFromFree;
    const nextPurchased = purchased - deductFromPurchased;

    db.prepare(
      `UPDATE user_token_accounts
       SET monthly_free_remaining = ?,
           purchased_tokens = ?,
           total_tokens_consumed = total_tokens_consumed + ?,
           total_requests = total_requests + 1,
           updated_at = ?
       WHERE user_id = ?`
    ).run(nextFree, nextPurchased, safeCost, nowIso, wallet.userId);

    db.prepare(
      `INSERT INTO token_transactions (id, user_id, kind, tokens_delta, amount_usd_cents, provider, external_ref, description, created_at)
       VALUES (?, ?, 'usage', ?, 0, 'system', NULL, ?, ?)`
    ).run(crypto.randomUUID(), wallet.userId, -safeCost, description, nowIso);

    const updated = db.prepare('SELECT * FROM user_token_accounts WHERE user_id = ?').get(wallet.userId);
    db.exec('COMMIT');
    return {
      ok: true,
      tokensCharged: safeCost,
      wallet: mapWalletRow(updated),
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {}
    throw err;
  }
}

export function creditPurchasedTokens(params: {
  userId: string;
  email?: string | null;
  tokens: number;
  amountUsdCents: number;
  provider: 'stripe' | 'paypal' | 'eft';
  externalRef: string;
  description: string;
}): { alreadyProcessed: boolean; wallet: WalletSnapshot } {
  const wallet = getOrCreateWallet(params.userId, params.email);
  const nowIso = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    const existingTx = db
      .prepare('SELECT id FROM token_transactions WHERE external_ref = ?')
      .get(params.externalRef);

    if (existingTx) {
      const currentRow = db.prepare('SELECT * FROM user_token_accounts WHERE user_id = ?').get(wallet.userId);
      db.exec('COMMIT');
      return { alreadyProcessed: true, wallet: mapWalletRow(currentRow) };
    }

    db.prepare(
      `INSERT INTO token_transactions (id, user_id, kind, tokens_delta, amount_usd_cents, provider, external_ref, description, created_at)
       VALUES (?, ?, 'topup', ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      wallet.userId,
      params.tokens,
      params.amountUsdCents,
      params.provider,
      params.externalRef,
      params.description,
      nowIso
    );

    db.prepare(
      `UPDATE user_token_accounts
       SET purchased_tokens = purchased_tokens + ?,
           plan = CASE WHEN plan = 'Free' THEN 'Pro Tokens' ELSE plan END,
           updated_at = ?
       WHERE user_id = ?`
    ).run(params.tokens, nowIso, wallet.userId);

    const updated = db.prepare('SELECT * FROM user_token_accounts WHERE user_id = ?').get(wallet.userId);
    db.exec('COMMIT');
    return { alreadyProcessed: false, wallet: mapWalletRow(updated) };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {}
    throw err;
  }
}

export function getTokenTransactions(userId: string, limit = 25): TokenTransactionRecord[] {
  const rows = db
    .prepare('SELECT * FROM token_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(userId, limit) as any[];

  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    kind: r.kind,
    tokensDelta: Number(r.tokens_delta),
    amountUsdCents: Number(r.amount_usd_cents || 0),
    provider: String(r.provider || 'system'),
    externalRef: r.external_ref ? String(r.external_ref) : null,
    description: String(r.description || ''),
    createdAt: String(r.created_at),
  }));
}

// --- Profile Preferences, Glossary, Library & Integrations Tables ---
db.exec(`
  CREATE TABLE IF NOT EXISTS user_preferences (
    user_id TEXT PRIMARY KEY,
    default_source_lang TEXT NOT NULL DEFAULT 'en',
    default_target_lang TEXT NOT NULL DEFAULT 'sw',
    default_region TEXT NOT NULL DEFAULT 'General',
    default_tone TEXT NOT NULL DEFAULT 'Business',
    auto_back_translation INTEGER NOT NULL DEFAULT 1,
    preserve_placeholders INTEGER NOT NULL DEFAULT 1,
    include_phonetics INTEGER NOT NULL DEFAULT 1,
    low_balance_alert INTEGER NOT NULL DEFAULT 150,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_glossary_terms (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    source TEXT NOT NULL,
    target TEXT NOT NULL,
    lock_verbatim INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_library_bookmarks (
    user_id TEXT NOT NULL,
    item_key TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, item_key)
  );

  CREATE TABLE IF NOT EXISTS user_custom_library (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    text TEXT NOT NULL,
    source TEXT NOT NULL,
    target TEXT NOT NULL,
    tone TEXT NOT NULL DEFAULT 'Business',
    meaning TEXT NOT NULL,
    domain TEXT NOT NULL DEFAULT 'Operations',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS integration_api_keys (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    email TEXT,
    name TEXT NOT NULL,
    key_prefix TEXT NOT NULL,
    key_hash TEXT NOT NULL UNIQUE,
    scopes TEXT NOT NULL DEFAULT 'translate,strategy,analyze',
    request_count INTEGER NOT NULL DEFAULT 0,
    last_used_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS integration_webhooks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    events TEXT NOT NULL,
    signing_secret TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    last_status INTEGER,
    last_triggered_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS integration_connectors (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0,
    workspace_label TEXT NOT NULL DEFAULT '',
    webhook_url TEXT NOT NULL DEFAULT '',
    default_target_lang TEXT NOT NULL DEFAULT 'sw',
    sync_mode TEXT NOT NULL DEFAULT 'manual',
    last_tested_at TEXT,
    last_status TEXT,
    updated_at TEXT NOT NULL,
    UNIQUE(user_id, provider)
  );

  CREATE TABLE IF NOT EXISTS integration_delivery_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_name TEXT NOT NULL,
    event TEXT NOT NULL,
    status_code INTEGER,
    latency_ms INTEGER,
    ok INTEGER NOT NULL,
    response_summary TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

export interface UserPreferencesRecord {
  userId: string;
  defaultSourceLang: string;
  defaultTargetLang: string;
  defaultRegion: string;
  defaultTone: string;
  autoBackTranslation: boolean;
  preservePlaceholders: boolean;
  includePhonetics: boolean;
  lowBalanceAlert: number;
  updatedAt: string;
}

export interface GlossaryTermRecord {
  id: string;
  userId: string;
  source: string;
  target: string;
  lockVerbatim: boolean;
  notes: string;
  createdAt: string;
}

export interface CustomLibraryRecord {
  id: string;
  userId: string;
  type: string;
  text: string;
  source: string;
  target: string;
  tone: string;
  meaning: string;
  domain: string;
  createdAt: string;
}

export interface IntegrationApiKeyRecord {
  id: string;
  userId: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  requestCount: number;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface IntegrationWebhookRecord {
  id: string;
  userId: string;
  name: string;
  url: string;
  events: string[];
  signingSecretMasked: string;
  enabled: boolean;
  lastStatus: number | null;
  lastTriggeredAt: string | null;
  createdAt: string;
}

export interface IntegrationConnectorRecord {
  id: string;
  userId: string;
  provider: string;
  enabled: boolean;
  workspaceLabel: string;
  webhookUrlMasked: string;
  hasWebhookUrl: boolean;
  defaultTargetLang: string;
  syncMode: string;
  lastTestedAt: string | null;
  lastStatus: string | null;
  updatedAt: string;
}

export interface IntegrationDeliveryLogRecord {
  id: string;
  userId: string;
  targetType: 'webhook' | 'connector';
  targetName: string;
  event: string;
  statusCode: number | null;
  latencyMs: number | null;
  ok: boolean;
  responseSummary: string;
  createdAt: string;
}

function maskUrlOrSecret(raw: string): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (s.length <= 12) return '••••••••';
  return `${s.slice(0, 10)}••••${s.slice(-4)}`;
}

export function getOrCreateUserPreferences(userId: string): UserPreferencesRecord {
  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO user_preferences
     (user_id, default_source_lang, default_target_lang, default_region, default_tone, auto_back_translation, preserve_placeholders, include_phonetics, low_balance_alert, updated_at)
     VALUES (?, 'en', 'sw', 'General', 'Business', 1, 1, 1, 150, ?)`
  ).run(userId, nowIso);
  const row = db.prepare('SELECT * FROM user_preferences WHERE user_id = ?').get(userId) as any;
  return {
    userId: String(row.user_id),
    defaultSourceLang: String(row.default_source_lang),
    defaultTargetLang: String(row.default_target_lang),
    defaultRegion: String(row.default_region),
    defaultTone: String(row.default_tone),
    autoBackTranslation: Boolean(row.auto_back_translation),
    preservePlaceholders: Boolean(row.preserve_placeholders),
    includePhonetics: Boolean(row.include_phonetics),
    lowBalanceAlert: Number(row.low_balance_alert ?? 150),
    updatedAt: String(row.updated_at),
  };
}

export function saveUserPreferences(
  userId: string,
  patch: Partial<Omit<UserPreferencesRecord, 'userId' | 'updatedAt'>>
): UserPreferencesRecord {
  const current = getOrCreateUserPreferences(userId);
  const next = {
    defaultSourceLang: String(patch.defaultSourceLang ?? current.defaultSourceLang).slice(0, 12),
    defaultTargetLang: String(patch.defaultTargetLang ?? current.defaultTargetLang).slice(0, 12),
    defaultRegion: String(patch.defaultRegion ?? current.defaultRegion).slice(0, 80),
    defaultTone: String(patch.defaultTone ?? current.defaultTone).slice(0, 40),
    autoBackTranslation: patch.autoBackTranslation ?? current.autoBackTranslation,
    preservePlaceholders: patch.preservePlaceholders ?? current.preservePlaceholders,
    includePhonetics: patch.includePhonetics ?? current.includePhonetics,
    lowBalanceAlert: Math.min(1000, Math.max(0, Number(patch.lowBalanceAlert ?? current.lowBalanceAlert) || 0)),
    updatedAt: new Date().toISOString(),
  };

  db.prepare(
    `UPDATE user_preferences
     SET default_source_lang = ?, default_target_lang = ?, default_region = ?, default_tone = ?,
         auto_back_translation = ?, preserve_placeholders = ?, include_phonetics = ?, low_balance_alert = ?, updated_at = ?
     WHERE user_id = ?`
  ).run(
    next.defaultSourceLang,
    next.defaultTargetLang,
    next.defaultRegion,
    next.defaultTone,
    next.autoBackTranslation ? 1 : 0,
    next.preservePlaceholders ? 1 : 0,
    next.includePhonetics ? 1 : 0,
    next.lowBalanceAlert,
    next.updatedAt,
    userId
  );

  return getOrCreateUserPreferences(userId);
}

export function listGlossaryTerms(userId: string): GlossaryTermRecord[] {
  const rows = db
    .prepare('SELECT * FROM user_glossary_terms WHERE user_id = ? ORDER BY created_at DESC LIMIT 200')
    .all(userId) as any[];
  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    source: String(r.source),
    target: String(r.target),
    lockVerbatim: Boolean(r.lock_verbatim),
    notes: String(r.notes || ''),
    createdAt: String(r.created_at),
  }));
}

export function addGlossaryTerm(
  userId: string,
  input: { source: string; target: string; lockVerbatim: boolean; notes?: string }
): GlossaryTermRecord {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const source = input.source.trim().slice(0, 120);
  const target = (input.lockVerbatim ? source : input.target.trim()).slice(0, 120);
  const notes = String(input.notes || '').trim().slice(0, 160);
  db.prepare(
    `INSERT INTO user_glossary_terms (id, user_id, source, target, lock_verbatim, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, userId, source, target, input.lockVerbatim ? 1 : 0, notes, createdAt);
  return {
    id,
    userId,
    source,
    target,
    lockVerbatim: Boolean(input.lockVerbatim),
    notes,
    createdAt,
  };
}

export function deleteGlossaryTerm(userId: string, id: string): boolean {
  const res = db.prepare('DELETE FROM user_glossary_terms WHERE id = ? AND user_id = ?').run(id, userId);
  return Number(res.changes || 0) > 0;
}

export function listLibraryBookmarks(userId: string): string[] {
  const rows = db
    .prepare('SELECT item_key FROM user_library_bookmarks WHERE user_id = ? ORDER BY created_at DESC')
    .all(userId) as any[];
  return rows.map((r) => String(r.item_key));
}

export function toggleLibraryBookmark(userId: string, itemKey: string): { saved: boolean; bookmarks: string[] } {
  const existing = db
    .prepare('SELECT item_key FROM user_library_bookmarks WHERE user_id = ? AND item_key = ?')
    .get(userId, itemKey);
  if (existing) {
    db.prepare('DELETE FROM user_library_bookmarks WHERE user_id = ? AND item_key = ?').run(userId, itemKey);
    return { saved: false, bookmarks: listLibraryBookmarks(userId) };
  }
  db.prepare('INSERT INTO user_library_bookmarks (user_id, item_key, created_at) VALUES (?, ?, ?)').run(
    userId,
    itemKey,
    new Date().toISOString()
  );
  return { saved: true, bookmarks: listLibraryBookmarks(userId) };
}

export function listCustomLibraryItems(userId: string): CustomLibraryRecord[] {
  const rows = db
    .prepare('SELECT * FROM user_custom_library WHERE user_id = ? ORDER BY created_at DESC LIMIT 200')
    .all(userId) as any[];
  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    type: String(r.type),
    text: String(r.text),
    source: String(r.source),
    target: String(r.target),
    tone: String(r.tone),
    meaning: String(r.meaning),
    domain: String(r.domain || 'Operations'),
    createdAt: String(r.created_at),
  }));
}

export function createCustomLibraryItem(
  userId: string,
  input: { type: string; text: string; source: string; target: string; tone?: string; meaning: string; domain?: string }
): CustomLibraryRecord {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const item: CustomLibraryRecord = {
    id,
    userId,
    type: String(input.type || 'Phrase').slice(0, 40),
    text: String(input.text).trim().slice(0, 800),
    source: String(input.source || 'English').slice(0, 40),
    target: String(input.target || 'Swahili').slice(0, 40),
    tone: String(input.tone || 'Business').slice(0, 40),
    meaning: String(input.meaning).trim().slice(0, 800),
    domain: String(input.domain || 'Operations').slice(0, 60),
    createdAt,
  };
  db.prepare(
    `INSERT INTO user_custom_library (id, user_id, type, text, source, target, tone, meaning, domain, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(item.id, item.userId, item.type, item.text, item.source, item.target, item.tone, item.meaning, item.domain, item.createdAt);
  return item;
}

export function deleteCustomLibraryItem(userId: string, id: string): boolean {
  const res = db.prepare('DELETE FROM user_custom_library WHERE id = ? AND user_id = ?').run(id, userId);
  return Number(res.changes || 0) > 0;
}

// --- Integrations: API Keys, Webhooks, Workspace Connectors, Delivery Logs ---
export function listApiKeys(userId: string): IntegrationApiKeyRecord[] {
  const rows = db
    .prepare('SELECT id, user_id, name, key_prefix, scopes, request_count, last_used_at, created_at FROM integration_api_keys WHERE user_id = ? ORDER BY created_at DESC')
    .all(userId) as any[];
  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    name: String(r.name),
    keyPrefix: String(r.key_prefix),
    scopes: String(r.scopes || 'translate,strategy').split(',').filter(Boolean),
    requestCount: Number(r.request_count || 0),
    lastUsedAt: r.last_used_at ? String(r.last_used_at) : null,
    createdAt: String(r.created_at),
  }));
}

export function createApiKey(
  userId: string,
  email: string | null,
  name: string,
  scopes: string[] = ['translate', 'strategy', 'analyze']
): { record: IntegrationApiKeyRecord; rawKey: string } {
  const rawSecret = crypto.randomBytes(24).toString('hex');
  const rawKey = `olho_live_${rawSecret}`;
  const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
  const keyPrefix = `${rawKey.slice(0, 16)}...${rawKey.slice(-4)}`;
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const cleanName = name.trim().slice(0, 80) || 'Workspace API Key';
  const cleanScopes = (scopes.length > 0 ? scopes : ['translate']).map((s) => s.trim()).filter(Boolean).slice(0, 8);

  db.prepare(
    `INSERT INTO integration_api_keys (id, user_id, email, name, key_prefix, key_hash, scopes, request_count, last_used_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)`
  ).run(id, userId, email || null, cleanName, keyPrefix, keyHash, cleanScopes.join(','), createdAt);

  return {
    record: {
      id,
      userId,
      name: cleanName,
      keyPrefix,
      scopes: cleanScopes,
      requestCount: 0,
      lastUsedAt: null,
      createdAt,
    },
    rawKey,
  };
}

export function verifyApiKey(rawKey: string): { userId: string; email: string | null; keyId: string } | null {
  const clean = (rawKey || '').trim();
  if (!clean.startsWith('olho_live_')) return null;
  const keyHash = crypto.createHash('sha256').update(clean).digest('hex');
  const row = db
    .prepare('SELECT id, user_id, email FROM integration_api_keys WHERE key_hash = ?')
    .get(keyHash) as any;
  if (!row) return null;

  db.prepare(
    'UPDATE integration_api_keys SET request_count = request_count + 1, last_used_at = ? WHERE id = ?'
  ).run(new Date().toISOString(), row.id);

  return {
    keyId: String(row.id),
    userId: String(row.user_id),
    email: row.email ? String(row.email) : null,
  };
}

export function revokeApiKey(userId: string, id: string): boolean {
  const res = db.prepare('DELETE FROM integration_api_keys WHERE id = ? AND user_id = ?').run(id, userId);
  return Number(res.changes || 0) > 0;
}

export function listIntegrationWebhooks(userId: string): IntegrationWebhookRecord[] {
  const rows = db
    .prepare('SELECT * FROM integration_webhooks WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(userId) as any[];
  return rows.map((r) => {
    let parsedEvents: string[] = [];
    try {
      parsedEvents = JSON.parse(String(r.events || '[]'));
    } catch {
      parsedEvents = [];
    }
    return {
      id: String(r.id),
      userId: String(r.user_id),
      name: String(r.name),
      url: String(r.url),
      events: Array.isArray(parsedEvents) ? parsedEvents : [],
      signingSecretMasked: maskUrlOrSecret(String(r.signing_secret)),
      enabled: Boolean(r.enabled),
      lastStatus: r.last_status !== null && r.last_status !== undefined ? Number(r.last_status) : null,
      lastTriggeredAt: r.last_triggered_at ? String(r.last_triggered_at) : null,
      createdAt: String(r.created_at),
    };
  });
}

export function createIntegrationWebhook(
  userId: string,
  input: { name: string; url: string; events: string[] }
): { webhook: IntegrationWebhookRecord; signingSecret: string } {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const signingSecret = `whsec_olho_${crypto.randomBytes(18).toString('hex')}`;
  const cleanEvents = Array.from(new Set(input.events.map((e) => e.trim()).filter(Boolean))).slice(0, 10);

  db.prepare(
    `INSERT INTO integration_webhooks (id, user_id, name, url, events, signing_secret, enabled, last_status, last_triggered_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, NULL, NULL, ?)`
  ).run(id, userId, input.name.trim().slice(0, 80), input.url.trim(), JSON.stringify(cleanEvents), signingSecret, createdAt);

  return {
    webhook: {
      id,
      userId,
      name: input.name.trim().slice(0, 80),
      url: input.url.trim(),
      events: cleanEvents,
      signingSecretMasked: maskUrlOrSecret(signingSecret),
      enabled: true,
      lastStatus: null,
      lastTriggeredAt: null,
      createdAt,
    },
    signingSecret,
  };
}

export function toggleIntegrationWebhook(userId: string, id: string, enabled: boolean): boolean {
  const res = db
    .prepare('UPDATE integration_webhooks SET enabled = ? WHERE id = ? AND user_id = ?')
    .run(enabled ? 1 : 0, id, userId);
  return Number(res.changes || 0) > 0;
}

export function deleteIntegrationWebhook(userId: string, id: string): boolean {
  const res = db.prepare('DELETE FROM integration_webhooks WHERE id = ? AND user_id = ?').run(id, userId);
  return Number(res.changes || 0) > 0;
}

export function getRawWebhookForTest(
  userId: string,
  id: string
): { id: string; name: string; url: string; signingSecret: string } | null {
  const row = db
    .prepare('SELECT id, name, url, signing_secret FROM integration_webhooks WHERE id = ? AND user_id = ?')
    .get(id, userId) as any;
  if (!row) return null;
  return {
    id: String(row.id),
    name: String(row.name),
    url: String(row.url),
    signingSecret: String(row.signing_secret),
  };
}

export function updateWebhookDeliveryStatus(id: string, status: number): void {
  db.prepare('UPDATE integration_webhooks SET last_status = ?, last_triggered_at = ? WHERE id = ?').run(
    status,
    new Date().toISOString(),
    id
  );
}

export function listIntegrationConnectors(userId: string): IntegrationConnectorRecord[] {
  const rows = db
    .prepare('SELECT * FROM integration_connectors WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId) as any[];
  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    provider: String(r.provider),
    enabled: Boolean(r.enabled),
    workspaceLabel: String(r.workspace_label || ''),
    webhookUrlMasked: maskUrlOrSecret(String(r.webhook_url || '')),
    hasWebhookUrl: Boolean(String(r.webhook_url || '').trim()),
    defaultTargetLang: String(r.default_target_lang || 'sw'),
    syncMode: String(r.sync_mode || 'manual'),
    lastTestedAt: r.last_tested_at ? String(r.last_tested_at) : null,
    lastStatus: r.last_status ? String(r.last_status) : null,
    updatedAt: String(r.updated_at),
  }));
}

export function upsertIntegrationConnector(
  userId: string,
  input: {
    provider: string;
    enabled: boolean;
    workspaceLabel?: string;
    webhookUrl?: string;
    defaultTargetLang?: string;
    syncMode?: string;
  }
): IntegrationConnectorRecord {
  const nowIso = new Date().toISOString();
  const existing = db
    .prepare('SELECT * FROM integration_connectors WHERE user_id = ? AND provider = ?')
    .get(userId, input.provider) as any;

  const nextWebhookUrl =
    input.webhookUrl !== undefined && input.webhookUrl.trim() !== ''
      ? input.webhookUrl.trim()
      : existing
      ? String(existing.webhook_url || '')
      : '';

  if (existing) {
    db.prepare(
      `UPDATE integration_connectors
       SET enabled = ?, workspace_label = ?, webhook_url = ?, default_target_lang = ?, sync_mode = ?, updated_at = ?
       WHERE user_id = ? AND provider = ?`
    ).run(
      input.enabled ? 1 : 0,
      String(input.workspaceLabel ?? existing.workspace_label).slice(0, 100),
      nextWebhookUrl,
      String(input.defaultTargetLang ?? existing.default_target_lang).slice(0, 12),
      String(input.syncMode ?? existing.sync_mode).slice(0, 32),
      nowIso,
      userId,
      input.provider
    );
  } else {
    db.prepare(
      `INSERT INTO integration_connectors
       (id, user_id, provider, enabled, workspace_label, webhook_url, default_target_lang, sync_mode, last_tested_at, last_status, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)`
    ).run(
      crypto.randomUUID(),
      userId,
      input.provider,
      input.enabled ? 1 : 0,
      String(input.workspaceLabel || '').slice(0, 100),
      nextWebhookUrl,
      String(input.defaultTargetLang || 'sw').slice(0, 12),
      String(input.syncMode || 'manual').slice(0, 32),
      nowIso
    );
  }

  const row = db
    .prepare('SELECT * FROM integration_connectors WHERE user_id = ? AND provider = ?')
    .get(userId, input.provider) as any;

  return {
    id: String(row.id),
    userId: String(row.user_id),
    provider: String(row.provider),
    enabled: Boolean(row.enabled),
    workspaceLabel: String(row.workspace_label || ''),
    webhookUrlMasked: maskUrlOrSecret(String(row.webhook_url || '')),
    hasWebhookUrl: Boolean(String(row.webhook_url || '').trim()),
    defaultTargetLang: String(row.default_target_lang || 'sw'),
    syncMode: String(row.sync_mode || 'manual'),
    lastTestedAt: row.last_tested_at ? String(row.last_tested_at) : null,
    lastStatus: row.last_status ? String(row.last_status) : null,
    updatedAt: String(row.updated_at),
  };
}

export function getRawConnectorWebhookUrl(userId: string, provider: string): string | null {
  const row = db
    .prepare('SELECT webhook_url FROM integration_connectors WHERE user_id = ? AND provider = ?')
    .get(userId, provider) as any;
  return row?.webhook_url ? String(row.webhook_url) : null;
}

export function recordConnectorTestStatus(userId: string, provider: string, statusText: string): void {
  db.prepare('UPDATE integration_connectors SET last_tested_at = ?, last_status = ?, updated_at = ? WHERE user_id = ? AND provider = ?').run(
    new Date().toISOString(),
    statusText,
    new Date().toISOString(),
    userId,
    provider
  );
}

export function appendIntegrationDeliveryLog(entry: {
  userId: string;
  targetType: 'webhook' | 'connector';
  targetName: string;
  event: string;
  statusCode: number | null;
  latencyMs: number | null;
  ok: boolean;
  responseSummary: string;
}): IntegrationDeliveryLogRecord {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO integration_delivery_logs (id, user_id, target_type, target_name, event, status_code, latency_ms, ok, response_summary, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    entry.userId,
    entry.targetType,
    entry.targetName.slice(0, 80),
    entry.event.slice(0, 60),
    entry.statusCode,
    entry.latencyMs,
    entry.ok ? 1 : 0,
    entry.responseSummary.slice(0, 200),
    createdAt
  );
  db.prepare(
    `DELETE FROM integration_delivery_logs WHERE user_id = ? AND id NOT IN (
       SELECT id FROM integration_delivery_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 80
     )`
  ).run(entry.userId, entry.userId);
  return { id, ...entry, createdAt };
}

export function listIntegrationDeliveryLogs(userId: string, limit = 25): IntegrationDeliveryLogRecord[] {
  const rows = db
    .prepare('SELECT * FROM integration_delivery_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(userId, limit) as any[];
  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    targetType: r.target_type === 'connector' ? 'connector' : 'webhook',
    targetName: String(r.target_name),
    event: String(r.event),
    statusCode: r.status_code !== null && r.status_code !== undefined ? Number(r.status_code) : null,
    latencyMs: r.latency_ms !== null && r.latency_ms !== undefined ? Number(r.latency_ms) : null,
    ok: Boolean(r.ok),
    responseSummary: String(r.response_summary || ''),
    createdAt: String(r.created_at),
  }));
}

// --- Contracts (54 African Jurisdictions) Tables & Helpers ---
db.exec(`
  CREATE TABLE IF NOT EXISTS contracts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    owner_email TEXT,
    title TEXT NOT NULL,
    contract_type TEXT NOT NULL,
    jurisdiction_code TEXT NOT NULL,
    jurisdiction_name TEXT NOT NULL,
    governing_law TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'English',
    localized_language TEXT,
    currency TEXT NOT NULL DEFAULT 'USD',
    contract_value TEXT NOT NULL DEFAULT '',
    counterparty_name TEXT NOT NULL DEFAULT '',
    counterparty_email TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft',
    direction TEXT NOT NULL DEFAULT 'outbound',
    summary TEXT NOT NULL DEFAULT '',
    clauses_json TEXT NOT NULL DEFAULT '[]',
    body_markdown TEXT NOT NULL DEFAULT '',
    localized_title TEXT,
    localized_body TEXT,
    share_token TEXT,
    share_enabled INTEGER NOT NULL DEFAULT 1,
    sent_at TEXT,
    first_viewed_at TEXT,
    last_viewed_at TEXT,
    signed_at TEXT,
    signer_name TEXT,
    signer_title TEXT,
    signer_email TEXT,
    signature_data TEXT,
    signer_ip TEXT,
    total_views INTEGER NOT NULL DEFAULT 0,
    unique_views INTEGER NOT NULL DEFAULT 0,
    total_read_seconds INTEGER NOT NULL DEFAULT 0,
    max_scroll_pct INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_contracts_user ON contracts(user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_contracts_token ON contracts(share_token);

  CREATE TABLE IF NOT EXISTS contract_events (
    id TEXT PRIMARY KEY,
    contract_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    actor_label TEXT NOT NULL,
    actor_email TEXT,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    ip_address TEXT,
    user_agent TEXT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_contract_events_cid ON contract_events(contract_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS contract_unique_views (
    contract_id TEXT NOT NULL,
    visitor_hash TEXT NOT NULL,
    first_seen_at TEXT NOT NULL,
    PRIMARY KEY (contract_id, visitor_hash)
  );
`);

export interface DbContractClause {
  id: string;
  heading: string;
  body: string;
}

export interface DbContractRecord {
  id: string;
  userId: string;
  ownerEmail: string | null;
  title: string;
  contractType: string;
  jurisdictionCode: string;
  jurisdictionName: string;
  governingLaw: string;
  language: string;
  localizedLanguage: string | null;
  currency: string;
  contractValue: string;
  counterpartyName: string;
  counterpartyEmail: string;
  status: 'draft' | 'sent' | 'viewed' | 'signed' | 'declined';
  direction: 'outbound' | 'inbound';
  summary: string;
  clauses: DbContractClause[];
  bodyMarkdown: string;
  localizedTitle: string | null;
  localizedBody: string | null;
  shareToken: string | null;
  shareEnabled: boolean;
  sentAt: string | null;
  firstViewedAt: string | null;
  lastViewedAt: string | null;
  signedAt: string | null;
  signerName: string | null;
  signerTitle: string | null;
  signerEmail: string | null;
  signatureData: string | null;
  totalViews: number;
  uniqueViews: number;
  totalReadSeconds: number;
  maxScrollPct: number;
  createdAt: string;
  updatedAt: string;
}

export interface DbContractEventRecord {
  id: string;
  contractId: string;
  eventType:
    | 'created'
    | 'edited'
    | 'localized'
    | 'link_generated'
    | 'sent'
    | 'received'
    | 'link_clicked'
    | 'viewed'
    | 'scroll_milestone'
    | 'signed'
    | 'declined';
  actorLabel: string;
  actorEmail: string | null;
  metadata: Record<string, any>;
  ipAddress: string | null;
  createdAt: string;
}

function mapContractRow(r: any): DbContractRecord {
  let clauses: DbContractClause[] = [];
  try {
    const parsed = JSON.parse(String(r.clauses_json || '[]'));
    if (Array.isArray(parsed)) {
      clauses = parsed.map((c: any, idx: number) => ({
        id: String(c?.id || `clause-${idx + 1}`),
        heading: String(c?.heading || `Clause ${idx + 1}`),
        body: String(c?.body || ''),
      }));
    }
  } catch {
    clauses = [];
  }
  const statusVal = String(r.status || 'draft');
  const status = (['draft', 'sent', 'viewed', 'signed', 'declined'].includes(statusVal)
    ? statusVal
    : 'draft') as DbContractRecord['status'];

  return {
    id: String(r.id),
    userId: String(r.user_id),
    ownerEmail: r.owner_email ? String(r.owner_email) : null,
    title: String(r.title || 'Untitled Contract'),
    contractType: String(r.contract_type || 'Commercial Agreement'),
    jurisdictionCode: String(r.jurisdiction_code || 'NG'),
    jurisdictionName: String(r.jurisdiction_name || 'Nigeria'),
    governingLaw: String(r.governing_law || ''),
    language: String(r.language || 'English'),
    localizedLanguage: r.localized_language ? String(r.localized_language) : null,
    currency: String(r.currency || 'USD'),
    contractValue: String(r.contract_value || ''),
    counterpartyName: String(r.counterparty_name || ''),
    counterpartyEmail: String(r.counterparty_email || ''),
    status,
    direction: r.direction === 'inbound' ? 'inbound' : 'outbound',
    summary: String(r.summary || ''),
    clauses,
    bodyMarkdown: String(r.body_markdown || ''),
    localizedTitle: r.localized_title ? String(r.localized_title) : null,
    localizedBody: r.localized_body ? String(r.localized_body) : null,
    shareToken: r.share_token ? String(r.share_token) : null,
    shareEnabled: Boolean(r.share_enabled),
    sentAt: r.sent_at ? String(r.sent_at) : null,
    firstViewedAt: r.first_viewed_at ? String(r.first_viewed_at) : null,
    lastViewedAt: r.last_viewed_at ? String(r.last_viewed_at) : null,
    signedAt: r.signed_at ? String(r.signed_at) : null,
    signerName: r.signer_name ? String(r.signer_name) : null,
    signerTitle: r.signer_title ? String(r.signer_title) : null,
    signerEmail: r.signer_email ? String(r.signer_email) : null,
    signatureData: r.signature_data ? String(r.signature_data) : null,
    totalViews: Number(r.total_views || 0),
    uniqueViews: Number(r.unique_views || 0),
    totalReadSeconds: Number(r.total_read_seconds || 0),
    maxScrollPct: Number(r.max_scroll_pct || 0),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapContractEventRow(r: any): DbContractEventRecord {
  let metadata: Record<string, any> = {};
  try {
    metadata = JSON.parse(String(r.metadata_json || '{}')) || {};
  } catch {
    metadata = {};
  }
  return {
    id: String(r.id),
    contractId: String(r.contract_id),
    eventType: String(r.event_type) as DbContractEventRecord['eventType'],
    actorLabel: String(r.actor_label || 'System'),
    actorEmail: r.actor_email ? String(r.actor_email) : null,
    metadata,
    ipAddress: r.ip_address ? String(r.ip_address) : null,
    createdAt: String(r.created_at),
  };
}

export function recordContractEvent(input: {
  contractId: string;
  eventType: DbContractEventRecord['eventType'];
  actorLabel: string;
  actorEmail?: string | null;
  metadata?: Record<string, any>;
  ipAddress?: string | null;
  userAgent?: string | null;
}): DbContractEventRecord {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const metadataJson = JSON.stringify(input.metadata || {});
  db.prepare(
    `INSERT INTO contract_events (id, contract_id, event_type, actor_label, actor_email, metadata_json, ip_address, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.contractId,
    input.eventType,
    input.actorLabel.slice(0, 120),
    input.actorEmail ? input.actorEmail.slice(0, 160) : null,
    metadataJson,
    input.ipAddress ? input.ipAddress.slice(0, 80) : null,
    input.userAgent ? input.userAgent.slice(0, 240) : null,
    createdAt
  );
  return {
    id,
    contractId: input.contractId,
    eventType: input.eventType,
    actorLabel: input.actorLabel.slice(0, 120),
    actorEmail: input.actorEmail ? input.actorEmail.slice(0, 160) : null,
    metadata: input.metadata || {},
    ipAddress: input.ipAddress ? input.ipAddress.slice(0, 80) : null,
    createdAt,
  };
}

export function listContractEvents(contractId: string, limit = 80): DbContractEventRecord[] {
  const rows = db
    .prepare('SELECT * FROM contract_events WHERE contract_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(contractId, limit) as any[];
  return rows.map(mapContractEventRow);
}

export function listUserContracts(userId: string, box?: string): DbContractRecord[] {
  let sql = 'SELECT * FROM contracts WHERE user_id = ?';
  const params: any[] = [userId];

  if (box === 'sent') {
    sql += " AND direction = 'outbound' AND status != 'draft'";
  } else if (box === 'received') {
    sql += " AND direction = 'inbound'";
  } else if (box === 'drafts') {
    sql += " AND status = 'draft'";
  } else if (box === 'signed') {
    sql += " AND status = 'signed'";
  }
  sql += ' ORDER BY updated_at DESC LIMIT 200';

  const rows = db.prepare(sql).all(...params) as any[];
  return rows.map(mapContractRow);
}

export function getContractByIdForUser(userId: string, contractId: string): DbContractRecord | null {
  const row = db
    .prepare('SELECT * FROM contracts WHERE id = ? AND user_id = ?')
    .get(contractId, userId) as any;
  return row ? mapContractRow(row) : null;
}

export function createContractRecord(input: {
  userId: string;
  ownerEmail: string | null;
  title: string;
  contractType: string;
  jurisdictionCode: string;
  jurisdictionName: string;
  governingLaw: string;
  language: string;
  currency: string;
  contractValue?: string;
  counterpartyName?: string;
  counterpartyEmail?: string;
  direction?: 'outbound' | 'inbound';
  status?: 'draft' | 'sent' | 'viewed' | 'signed' | 'declined';
  summary?: string;
  clauses?: DbContractClause[];
  bodyMarkdown?: string;
}): DbContractRecord {
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const shareToken = crypto.randomBytes(24).toString('base64url');
  const clauses = Array.isArray(input.clauses) ? input.clauses : [];

  db.prepare(
    `INSERT INTO contracts (
      id, user_id, owner_email, title, contract_type, jurisdiction_code, jurisdiction_name,
      governing_law, language, localized_language, currency, contract_value,
      counterparty_name, counterparty_email, status, direction, summary, clauses_json, body_markdown,
      localized_title, localized_body, share_token, share_enabled,
      total_views, unique_views, total_read_seconds, max_scroll_pct, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, 1, 0, 0, 0, 0, ?, ?)`
  ).run(
    id,
    input.userId,
    input.ownerEmail || null,
    String(input.title || 'Untitled Agreement').trim().slice(0, 180),
    String(input.contractType || 'Commercial Agreement').trim().slice(0, 100),
    String(input.jurisdictionCode || 'NG').trim().slice(0, 8),
    String(input.jurisdictionName || 'Nigeria').trim().slice(0, 100),
    String(input.governingLaw || '').trim().slice(0, 300),
    String(input.language || 'English').trim().slice(0, 60),
    String(input.currency || 'USD').trim().slice(0, 16),
    String(input.contractValue || '').trim().slice(0, 80),
    String(input.counterpartyName || '').trim().slice(0, 140),
    String(input.counterpartyEmail || '').trim().slice(0, 160),
    input.status || 'draft',
    input.direction === 'inbound' ? 'inbound' : 'outbound',
    String(input.summary || '').trim().slice(0, 1500),
    JSON.stringify(clauses),
    String(input.bodyMarkdown || ''),
    shareToken,
    nowIso,
    nowIso
  );

  recordContractEvent({
    contractId: id,
    eventType: input.direction === 'inbound' ? 'received' : 'created',
    actorLabel: input.ownerEmail || 'Workspace Owner',
    actorEmail: input.ownerEmail,
    metadata: {
      jurisdictionCode: input.jurisdictionCode,
      jurisdictionName: input.jurisdictionName,
      language: input.language,
    },
  });

  return getContractByIdForUser(input.userId, id)!;
}

export function updateContractRecord(
  userId: string,
  contractId: string,
  patch: Partial<{
    title: string;
    contractType: string;
    jurisdictionCode: string;
    jurisdictionName: string;
    governingLaw: string;
    language: string;
    localizedLanguage: string | null;
    currency: string;
    contractValue: string;
    counterpartyName: string;
    counterpartyEmail: string;
    summary: string;
    clauses: DbContractClause[];
    bodyMarkdown: string;
    localizedTitle: string | null;
    localizedBody: string | null;
    shareEnabled: boolean;
  }>,
  actorLabel = 'Workspace Editor',
  eventType: DbContractEventRecord['eventType'] = 'edited'
): DbContractRecord | null {
  const existing = getContractByIdForUser(userId, contractId);
  if (!existing) return null;

  const nowIso = new Date().toISOString();
  const nextTitle = patch.title !== undefined ? String(patch.title).trim().slice(0, 180) : existing.title;
  const nextType = patch.contractType !== undefined ? String(patch.contractType).trim().slice(0, 100) : existing.contractType;
  const nextJurCode = patch.jurisdictionCode !== undefined ? String(patch.jurisdictionCode).trim().slice(0, 8) : existing.jurisdictionCode;
  const nextJurName = patch.jurisdictionName !== undefined ? String(patch.jurisdictionName).trim().slice(0, 100) : existing.jurisdictionName;
  const nextGovLaw = patch.governingLaw !== undefined ? String(patch.governingLaw).trim().slice(0, 300) : existing.governingLaw;
  const nextLang = patch.language !== undefined ? String(patch.language).trim().slice(0, 60) : existing.language;
  const nextLocLang = patch.localizedLanguage !== undefined ? patch.localizedLanguage : existing.localizedLanguage;
  const nextCurrency = patch.currency !== undefined ? String(patch.currency).trim().slice(0, 16) : existing.currency;
  const nextValue = patch.contractValue !== undefined ? String(patch.contractValue).trim().slice(0, 80) : existing.contractValue;
  const nextCpName = patch.counterpartyName !== undefined ? String(patch.counterpartyName).trim().slice(0, 140) : existing.counterpartyName;
  const nextCpEmail = patch.counterpartyEmail !== undefined ? String(patch.counterpartyEmail).trim().slice(0, 160) : existing.counterpartyEmail;
  const nextSummary = patch.summary !== undefined ? String(patch.summary).trim().slice(0, 1500) : existing.summary;
  const nextClauses = patch.clauses !== undefined ? patch.clauses : existing.clauses;
  const nextBody = patch.bodyMarkdown !== undefined ? String(patch.bodyMarkdown) : existing.bodyMarkdown;
  const nextLocTitle = patch.localizedTitle !== undefined ? patch.localizedTitle : existing.localizedTitle;
  const nextLocBody = patch.localizedBody !== undefined ? patch.localizedBody : existing.localizedBody;
  const nextShareEnabled = patch.shareEnabled !== undefined ? patch.shareEnabled : existing.shareEnabled;

  db.prepare(
    `UPDATE contracts
     SET title = ?, contract_type = ?, jurisdiction_code = ?, jurisdiction_name = ?,
         governing_law = ?, language = ?, localized_language = ?, currency = ?, contract_value = ?,
         counterparty_name = ?, counterparty_email = ?, summary = ?, clauses_json = ?, body_markdown = ?,
         localized_title = ?, localized_body = ?, share_enabled = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    nextTitle,
    nextType,
    nextJurCode,
    nextJurName,
    nextGovLaw,
    nextLang,
    nextLocLang,
    nextCurrency,
    nextValue,
    nextCpName,
    nextCpEmail,
    nextSummary,
    JSON.stringify(nextClauses),
    nextBody,
    nextLocTitle,
    nextLocBody,
    nextShareEnabled ? 1 : 0,
    nowIso,
    contractId,
    userId
  );

  recordContractEvent({
    contractId,
    eventType,
    actorLabel,
    actorEmail: existing.ownerEmail,
    metadata: {
      localizedLanguage: nextLocLang,
      jurisdictionCode: nextJurCode,
    },
  });

  return getContractByIdForUser(userId, contractId);
}

export function deleteContractRecord(userId: string, contractId: string): boolean {
  const existing = getContractByIdForUser(userId, contractId);
  if (!existing) return false;
  db.prepare('DELETE FROM contract_events WHERE contract_id = ?').run(contractId);
  db.prepare('DELETE FROM contract_unique_views WHERE contract_id = ?').run(contractId);
  const res = db.prepare('DELETE FROM contracts WHERE id = ? AND user_id = ?').run(contractId, userId);
  return Number(res.changes || 0) > 0;
}

export function regenerateContractShareLink(
  userId: string,
  contractId: string,
  options?: { rotate?: boolean; enabled?: boolean }
): DbContractRecord | null {
  const existing = getContractByIdForUser(userId, contractId);
  if (!existing) return null;

  const nextToken =
    options?.rotate || !existing.shareToken ? crypto.randomBytes(24).toString('base64url') : existing.shareToken;
  const nextEnabled = options?.enabled !== undefined ? options.enabled : true;
  const nowIso = new Date().toISOString();

  db.prepare(
    `UPDATE contracts SET share_token = ?, share_enabled = ?, updated_at = ? WHERE id = ? AND user_id = ?`
  ).run(nextToken, nextEnabled ? 1 : 0, nowIso, contractId, userId);

  recordContractEvent({
    contractId,
    eventType: 'link_generated',
    actorLabel: existing.ownerEmail || 'Workspace Owner',
    actorEmail: existing.ownerEmail,
    metadata: { rotated: Boolean(options?.rotate), shareEnabled: nextEnabled },
  });

  return getContractByIdForUser(userId, contractId);
}

export function sendContractToCounterparty(
  userId: string,
  contractId: string,
  recipientName: string,
  recipientEmail: string
): { contract: DbContractRecord; inboundDeliveredToUserId: string | null } | null {
  const existing = getContractByIdForUser(userId, contractId);
  if (!existing) return null;

  const nowIso = new Date().toISOString();
  const shareToken = existing.shareToken || crypto.randomBytes(24).toString('base64url');
  const nextStatus = existing.status === 'signed' ? 'signed' : 'sent';
  const cleanName = recipientName.trim().slice(0, 140) || existing.counterpartyName || 'Counterparty';
  const cleanEmail = recipientEmail.trim().slice(0, 160) || existing.counterpartyEmail;

  db.prepare(
    `UPDATE contracts
     SET counterparty_name = ?, counterparty_email = ?, status = ?, share_token = ?,
         share_enabled = 1, sent_at = COALESCE(sent_at, ?), updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(cleanName, cleanEmail, nextStatus, shareToken, nowIso, nowIso, contractId, userId);

  recordContractEvent({
    contractId,
    eventType: 'sent',
    actorLabel: existing.ownerEmail || 'Sender',
    actorEmail: existing.ownerEmail,
    metadata: { recipientName: cleanName, recipientEmail: cleanEmail },
  });

  // Auto-deliver inbound copy if recipient email belongs to another workspace user account
  let inboundDeliveredToUserId: string | null = null;
  if (cleanEmail) {
    const recipientAccount = db
      .prepare('SELECT user_id, email FROM user_token_accounts WHERE LOWER(email) = LOWER(?) LIMIT 1')
      .get(cleanEmail) as { user_id: string; email: string } | undefined;

    if (recipientAccount && recipientAccount.user_id !== userId) {
      const existingInbound = db
        .prepare("SELECT id FROM contracts WHERE user_id = ? AND share_token = ? AND direction = 'inbound' LIMIT 1")
        .get(recipientAccount.user_id, shareToken) as { id: string } | undefined;

      if (!existingInbound) {
        const inboundId = crypto.randomUUID();
        db.prepare(
          `INSERT INTO contracts (
            id, user_id, owner_email, title, contract_type, jurisdiction_code, jurisdiction_name,
            governing_law, language, localized_language, currency, contract_value,
            counterparty_name, counterparty_email, status, direction, summary, clauses_json, body_markdown,
            localized_title, localized_body, share_token, share_enabled, sent_at,
            total_views, unique_views, total_read_seconds, max_scroll_pct, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sent', 'inbound', ?, ?, ?, ?, ?, ?, 1, ?, 0, 0, 0, 0, ?, ?)`
        ).run(
          inboundId,
          recipientAccount.user_id,
          existing.ownerEmail,
          existing.title,
          existing.contractType,
          existing.jurisdictionCode,
          existing.jurisdictionName,
          existing.governingLaw,
          existing.language,
          existing.localizedLanguage,
          existing.currency,
          existing.contractValue,
          existing.ownerEmail || 'Counterparty Sender',
          cleanEmail,
          existing.summary,
          JSON.stringify(existing.clauses),
          existing.bodyMarkdown,
          existing.localizedTitle,
          existing.localizedBody,
          shareToken,
          nowIso,
          nowIso,
          nowIso
        );
        recordContractEvent({
          contractId: inboundId,
          eventType: 'received',
          actorLabel: existing.ownerEmail || 'External Sender',
          actorEmail: existing.ownerEmail,
          metadata: { sourceContractId: contractId },
        });
      }
      inboundDeliveredToUserId = recipientAccount.user_id;
    }
  }

  return { contract: getContractByIdForUser(userId, contractId)!, inboundDeliveredToUserId };
}

export function receiveContractByTokenIntoInbox(
  userId: string,
  userEmail: string | null,
  token: string
): DbContractRecord | null {
  const sourceRow = db
    .prepare("SELECT * FROM contracts WHERE share_token = ? AND share_enabled = 1 AND direction = 'outbound' LIMIT 1")
    .get(token) as any;
  if (!sourceRow) return null;

  const existingInbound = db
    .prepare("SELECT * FROM contracts WHERE user_id = ? AND share_token = ? AND direction = 'inbound' LIMIT 1")
    .get(userId, token) as any;
  if (existingInbound) {
    return mapContractRow(existingInbound);
  }

  const inboundId = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT INTO contracts (
      id, user_id, owner_email, title, contract_type, jurisdiction_code, jurisdiction_name,
      governing_law, language, localized_language, currency, contract_value,
      counterparty_name, counterparty_email, status, direction, summary, clauses_json, body_markdown,
      localized_title, localized_body, share_token, share_enabled, sent_at, signed_at,
      signer_name, signer_title, signer_email, signature_data,
      total_views, unique_views, total_read_seconds, max_scroll_pct, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'inbound', ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, ?, ?)`
  ).run(
    inboundId,
    userId,
    sourceRow.owner_email || null,
    sourceRow.title,
    sourceRow.contract_type,
    sourceRow.jurisdiction_code,
    sourceRow.jurisdiction_name,
    sourceRow.governing_law,
    sourceRow.language,
    sourceRow.localized_language,
    sourceRow.currency,
    sourceRow.contract_value,
    sourceRow.owner_email || sourceRow.counterparty_name || 'External Counterparty',
    userEmail || sourceRow.counterparty_email || '',
    sourceRow.status === 'draft' ? 'sent' : sourceRow.status,
    sourceRow.summary,
    sourceRow.clauses_json,
    sourceRow.body_markdown,
    sourceRow.localized_title,
    sourceRow.localized_body,
    token,
    sourceRow.sent_at || nowIso,
    sourceRow.signed_at || null,
    sourceRow.signer_name || null,
    sourceRow.signer_title || null,
    sourceRow.signer_email || null,
    sourceRow.signature_data || null,
    nowIso,
    nowIso
  );

  recordContractEvent({
    contractId: inboundId,
    eventType: 'received',
    actorLabel: userEmail || 'Recipient Inbox',
    actorEmail: userEmail,
    metadata: { importedFromToken: true },
  });

  return getContractByIdForUser(userId, inboundId);
}

export function getPublicContractByToken(token: string): DbContractRecord | null {
  const clean = (token || '').trim();
  if (!clean) return null;
  const row = db
    .prepare("SELECT * FROM contracts WHERE share_token = ? AND share_enabled = 1 AND direction = 'outbound' LIMIT 1")
    .get(clean) as any;
  if (row) return mapContractRow(row);
  const fallback = db
    .prepare('SELECT * FROM contracts WHERE share_token = ? AND share_enabled = 1 ORDER BY created_at ASC LIMIT 1')
    .get(clean) as any;
  return fallback ? mapContractRow(fallback) : null;
}

export function trackPublicContractInteraction(params: {
  token: string;
  eventType: 'link_clicked' | 'viewed' | 'scroll_milestone';
  durationSeconds?: number;
  scrollPct?: number;
  visitorHash?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}): DbContractRecord | null {
  const pub = getPublicContractByToken(params.token);
  if (!pub) return null;

  const matchingRows = db
    .prepare('SELECT id, status, first_viewed_at, total_views, unique_views, total_read_seconds, max_scroll_pct FROM contracts WHERE share_token = ?')
    .all(params.token) as any[];
  const nowIso = new Date().toISOString();
  const safeDuration = Math.min(3600, Math.max(0, Math.floor(Number(params.durationSeconds) || 0)));
  const safeScroll = Math.min(100, Math.max(0, Math.floor(Number(params.scrollPct) || 0)));

  let isNewUniqueVisitor = false;
  if (params.visitorHash && (params.eventType === 'viewed' || params.eventType === 'link_clicked')) {
    const seen = db
      .prepare('SELECT visitor_hash FROM contract_unique_views WHERE contract_id = ? AND visitor_hash = ?')
      .get(pub.id, params.visitorHash);
    if (!seen) {
      isNewUniqueVisitor = true;
      db.prepare('INSERT OR IGNORE INTO contract_unique_views (contract_id, visitor_hash, first_seen_at) VALUES (?, ?, ?)').run(
        pub.id,
        params.visitorHash,
        nowIso
      );
    }
  }

  for (const row of matchingRows) {
    const nextStatus =
      row.status === 'signed' || row.status === 'declined'
        ? row.status
        : 'viewed';
    const viewInc = params.eventType === 'viewed' || params.eventType === 'link_clicked' ? 1 : 0;
    const uniqInc = isNewUniqueVisitor ? 1 : 0;
    const nextMaxScroll = Math.max(Number(row.max_scroll_pct || 0), safeScroll);

    db.prepare(
      `UPDATE contracts
       SET status = ?,
           first_viewed_at = COALESCE(first_viewed_at, ?),
           last_viewed_at = ?,
           total_views = total_views + ?,
           unique_views = unique_views + ?,
           total_read_seconds = total_read_seconds + ?,
           max_scroll_pct = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(
      nextStatus,
      nowIso,
      nowIso,
      viewInc,
      uniqInc,
      safeDuration,
      nextMaxScroll,
      nowIso,
      row.id
    );
  }

  recordContractEvent({
    contractId: pub.id,
    eventType: params.eventType,
    actorLabel: pub.counterpartyName || pub.counterpartyEmail || 'Recipient Viewer',
    actorEmail: pub.counterpartyEmail || null,
    metadata: { durationSeconds: safeDuration, scrollPct: safeScroll, uniqueVisitor: isNewUniqueVisitor },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return getPublicContractByToken(params.token);
}

export function signPublicContract(params: {
  token: string;
  signerName: string;
  signerTitle?: string;
  signerEmail?: string;
  signatureData: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}): { ok: true; contract: DbContractRecord } | { ok: false; status: number; error: string } {
  const pub = getPublicContractByToken(params.token);
  if (!pub) {
    return { ok: false, status: 404, error: 'Contract link is invalid or has been disabled.' };
  }
  if (pub.status === 'signed') {
    return { ok: false, status: 409, error: 'This contract has already been executed and signed.' };
  }
  const cleanName = String(params.signerName || '').trim().slice(0, 140);
  const cleanTitle = String(params.signerTitle || '').trim().slice(0, 120);
  const cleanEmail = String(params.signerEmail || pub.counterpartyEmail || '').trim().slice(0, 160);
  const cleanSig = String(params.signatureData || '').trim();

  if (!cleanName || !cleanSig) {
    return { ok: false, status: 400, error: 'Signer full name and signature capture are required.' };
  }
  const isSafeTypedSig = cleanSig.startsWith('typed:') && cleanSig.slice(6).trim().length > 0 && cleanSig.length <= 240;
  const isSafeRasterImageSig = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(cleanSig);
  if (!isSafeTypedSig && !isSafeRasterImageSig) {
    return {
      ok: false,
      status: 400,
      error: 'Signature must be a typed signature or a valid PNG/JPEG signature image.',
    };
  }
  if (cleanSig.length > 260_000) {
    return { ok: false, status: 400, error: 'Signature payload exceeds maximum allowed size.' };
  }

  const nowIso = new Date().toISOString();
  const matchingRows = db.prepare('SELECT id FROM contracts WHERE share_token = ?').all(params.token) as { id: string }[];

  for (const row of matchingRows) {
    db.prepare(
      `UPDATE contracts
       SET status = 'signed',
           signed_at = ?,
           signer_name = ?,
           signer_title = ?,
           signer_email = ?,
           signature_data = ?,
           signer_ip = ?,
           max_scroll_pct = 100,
           updated_at = ?
       WHERE id = ?`
    ).run(
      nowIso,
      cleanName,
      cleanTitle,
      cleanEmail,
      cleanSig,
      params.ipAddress ? params.ipAddress.slice(0, 80) : null,
      nowIso,
      row.id
    );

    recordContractEvent({
      contractId: row.id,
      eventType: 'signed',
      actorLabel: cleanName,
      actorEmail: cleanEmail || null,
      metadata: { signerTitle: cleanTitle || null, executedAt: nowIso },
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });
  }

  return { ok: true, contract: getPublicContractByToken(params.token)! };
}

export function declinePublicContract(params: {
  token: string;
  signerName?: string;
  reason?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}): { ok: true; contract: DbContractRecord } | { ok: false; status: number; error: string } {
  const pub = getPublicContractByToken(params.token);
  if (!pub) {
    return { ok: false, status: 404, error: 'Contract link is invalid or disabled.' };
  }
  if (pub.status === 'signed') {
    return { ok: false, status: 409, error: 'Signed contracts cannot be declined.' };
  }
  const nowIso = new Date().toISOString();
  const actor = String(params.signerName || pub.counterpartyName || 'Recipient').trim().slice(0, 140);
  const reason = String(params.reason || 'Declined by counterparty').trim().slice(0, 400);

  const matchingRows = db.prepare('SELECT id FROM contracts WHERE share_token = ?').all(params.token) as { id: string }[];
  for (const row of matchingRows) {
    db.prepare("UPDATE contracts SET status = 'declined', updated_at = ? WHERE id = ?").run(nowIso, row.id);
    recordContractEvent({
      contractId: row.id,
      eventType: 'declined',
      actorLabel: actor,
      actorEmail: pub.counterpartyEmail || null,
      metadata: { reason },
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });
  }

  return { ok: true, contract: getPublicContractByToken(params.token)! };
}

export function getContractsAnalytics(userId: string) {
  const contracts = listUserContracts(userId);
  const totalContracts = contracts.length;
  let outboundCount = 0;
  let inboundCount = 0;
  let draftCount = 0;
  let sentCount = 0;
  let viewedCount = 0;
  let signedCount = 0;
  let declinedCount = 0;
  let totalViews = 0;
  let totalUniqueViews = 0;
  let totalReadSeconds = 0;
  let sumScrollPct = 0;

  const jurMap = new Map<
    string,
    { jurisdictionCode: string; jurisdictionName: string; contractsCount: number; signedCount: number; viewsCount: number }
  >();
  const langMap = new Map<string, { language: string; contractsCount: number; localizedCount: number }>();

  for (const c of contracts) {
    if (c.direction === 'inbound') inboundCount++;
    else outboundCount++;

    if (c.status === 'draft') draftCount++;
    else if (c.status === 'sent') sentCount++;
    else if (c.status === 'viewed') viewedCount++;
    else if (c.status === 'signed') signedCount++;
    else if (c.status === 'declined') declinedCount++;

    totalViews += c.totalViews;
    totalUniqueViews += c.uniqueViews;
    totalReadSeconds += c.totalReadSeconds;
    sumScrollPct += c.maxScrollPct;

    const jEntry = jurMap.get(c.jurisdictionCode) || {
      jurisdictionCode: c.jurisdictionCode,
      jurisdictionName: c.jurisdictionName,
      contractsCount: 0,
      signedCount: 0,
      viewsCount: 0,
    };
    jEntry.contractsCount++;
    if (c.status === 'signed') jEntry.signedCount++;
    jEntry.viewsCount += c.totalViews;
    jurMap.set(c.jurisdictionCode, jEntry);

    const lEntry = langMap.get(c.language) || { language: c.language, contractsCount: 0, localizedCount: 0 };
    lEntry.contractsCount++;
    langMap.set(c.language, lEntry);

    if (c.localizedLanguage) {
      const locEntry = langMap.get(c.localizedLanguage) || {
        language: c.localizedLanguage,
        contractsCount: 0,
        localizedCount: 0,
      };
      locEntry.localizedCount++;
      langMap.set(c.localizedLanguage, locEntry);
    }
  }

  const sentOrBeyond = sentCount + viewedCount + signedCount + declinedCount;
  const signRatePct = sentOrBeyond > 0 ? Math.round((signedCount / sentOrBeyond) * 100) : 0;
  const avgReadSeconds = totalViews > 0 ? Math.round(totalReadSeconds / totalViews) : 0;
  const avgScrollPct = totalContracts > 0 ? Math.round(sumScrollPct / totalContracts) : 0;

  const contractIds = contracts.map((c) => c.id);
  const titleMap = new Map(contracts.map((c) => [c.id, c.title]));
  let recentEvents: any[] = [];
  if (contractIds.length > 0) {
    const placeholders = contractIds.map(() => '?').join(',');
    const eventRows = db
      .prepare(`SELECT * FROM contract_events WHERE contract_id IN (${placeholders}) ORDER BY created_at DESC LIMIT 40`)
      .all(...contractIds) as any[];
    recentEvents = eventRows.map((r) => ({
      ...mapContractEventRow(r),
      contractTitle: titleMap.get(String(r.contract_id)) || 'Contract',
    }));
  }

  return {
    totalContracts,
    outboundCount,
    inboundCount,
    draftCount,
    sentCount,
    viewedCount,
    signedCount,
    declinedCount,
    totalViews,
    totalUniqueViews,
    avgReadSeconds,
    avgScrollPct,
    signRatePct,
    jurisdictionsUsedCount: jurMap.size,
    totalAfricanJurisdictions: 54,
    byStatus: [
      { status: 'draft', count: draftCount },
      { status: 'sent', count: sentCount },
      { status: 'viewed', count: viewedCount },
      { status: 'signed', count: signedCount },
      { status: 'declined', count: declinedCount },
    ],
    byJurisdiction: Array.from(jurMap.values()).sort((a, b) => b.contractsCount - a.contractsCount),
    byLanguage: Array.from(langMap.values()).sort(
      (a, b) => b.contractsCount + b.localizedCount - (a.contractsCount + a.localizedCount)
    ),
    recentEvents,
  };
}

// --- AI Evaluation, African Benchmarks, Continuous Lifecycle & Verifiable Reports ---
db.exec(`
  CREATE TABLE IF NOT EXISTS eval_runs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    mode TEXT NOT NULL,
    model_id TEXT NOT NULL,
    baseline_model_id TEXT,
    pack_id TEXT NOT NULL,
    pack_name TEXT NOT NULL,
    target_hardware TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'completed',
    overall_score REAL NOT NULL DEFAULT 0,
    african_context_score REAL NOT NULL DEFAULT 0,
    accuracy_score REAL NOT NULL DEFAULT 0,
    hallucination_score REAL NOT NULL DEFAULT 0,
    linguistic_score REAL NOT NULL DEFAULT 0,
    instruction_score REAL NOT NULL DEFAULT 0,
    avg_latency_ms REAL NOT NULL DEFAULT 0,
    p50_latency_ms REAL NOT NULL DEFAULT 0,
    p95_latency_ms REAL NOT NULL DEFAULT 0,
    p99_latency_ms REAL NOT NULL DEFAULT 0,
    avg_tokens_per_sec REAL NOT NULL DEFAULT 0,
    total_prompt_tokens INTEGER NOT NULL DEFAULT 0,
    total_output_tokens INTEGER NOT NULL DEFAULT 0,
    total_tokens INTEGER NOT NULL DEFAULT 0,
    estimated_cost_usd REAL NOT NULL DEFAULT 0,
    cost_per_1k_requests_usd REAL NOT NULL DEFAULT 0,
    quality_per_dollar REAL NOT NULL DEFAULT 0,
    decision_status TEXT NOT NULL DEFAULT 'conditional',
    case_results_json TEXT NOT NULL,
    baseline_results_json TEXT,
    baseline_summary_json TEXT,
    host_snapshot_json TEXT NOT NULL,
    pipeline_id TEXT,
    drift_detected INTEGER NOT NULL DEFAULT 0,
    drift_delta REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_eval_runs_user_created ON eval_runs(user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS eval_pipelines (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    model_id TEXT NOT NULL,
    pack_id TEXT NOT NULL,
    target_hardware TEXT NOT NULL,
    cadence TEXT NOT NULL DEFAULT 'daily',
    quality_threshold REAL NOT NULL DEFAULT 82,
    max_p95_latency_ms REAL NOT NULL DEFAULT 3500,
    max_cost_per_1k_usd REAL NOT NULL DEFAULT 5.0,
    enabled INTEGER NOT NULL DEFAULT 1,
    last_run_id TEXT,
    last_run_at TEXT,
    next_run_at TEXT,
    last_score REAL,
    last_p95_latency_ms REAL,
    consecutive_passes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_eval_pipelines_user ON eval_pipelines(user_id, updated_at DESC);

  CREATE TABLE IF NOT EXISTS eval_alerts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    pipeline_id TEXT,
    pipeline_name TEXT,
    run_id TEXT NOT NULL,
    severity TEXT NOT NULL,
    metric TEXT NOT NULL,
    baseline_value REAL NOT NULL,
    observed_value REAL NOT NULL,
    threshold_value REAL NOT NULL,
    message TEXT NOT NULL,
    acknowledged INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_eval_alerts_user ON eval_alerts(user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS eval_reports (
    id TEXT PRIMARY KEY,
    report_code TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL,
    run_id TEXT NOT NULL,
    title TEXT NOT NULL,
    organization_name TEXT NOT NULL,
    intended_use TEXT NOT NULL,
    jurisdiction_code TEXT NOT NULL,
    model_evaluated TEXT NOT NULL,
    decision_verdict TEXT NOT NULL,
    executive_summary TEXT NOT NULL,
    overall_score REAL NOT NULL,
    african_context_score REAL NOT NULL,
    p95_latency_ms REAL NOT NULL,
    cost_per_1k_usd REAL NOT NULL,
    payload_hash TEXT NOT NULL,
    signature_hmac TEXT NOT NULL,
    canonical_payload TEXT NOT NULL,
    share_token TEXT UNIQUE,
    share_enabled INTEGER NOT NULL DEFAULT 1,
    verify_count INTEGER NOT NULL DEFAULT 0,
    last_verified_at TEXT,
    issued_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_eval_reports_user ON eval_reports(user_id, issued_at DESC);
`);

function getEvalSigningSecret(): string {
  return getOrCreatePersistentSecret('EVAL_REPORT_SIGNING_SECRET', process.env.EVAL_REPORT_SIGNING_SECRET);
}

export function computeNextEvalRunIso(cadence: string, fromDate = new Date()): string | null {
  if (cadence === 'on_deploy') return null;
  const d = new Date(fromDate.getTime());
  if (cadence === 'hourly') d.setHours(d.getHours() + 1);
  else if (cadence === 'weekly') d.setDate(d.getDate() + 7);
  else d.setDate(d.getDate() + 1);
  return d.toISOString();
}

function mapEvalRunRow(r: any) {
  let caseResults: any[] = [];
  let baselineResults: any[] | null = null;
  let baselineSummary: any = null;
  let hostSnapshot: any = {};
  try {
    caseResults = JSON.parse(String(r.case_results_json || '[]'));
  } catch {
    caseResults = [];
  }
  try {
    baselineResults = r.baseline_results_json ? JSON.parse(String(r.baseline_results_json)) : null;
  } catch {
    baselineResults = null;
  }
  try {
    baselineSummary = r.baseline_summary_json ? JSON.parse(String(r.baseline_summary_json)) : null;
  } catch {
    baselineSummary = null;
  }
  try {
    hostSnapshot = JSON.parse(String(r.host_snapshot_json || '{}'));
  } catch {
    hostSnapshot = {};
  }
  return {
    id: String(r.id),
    userId: String(r.user_id),
    title: String(r.title),
    mode: String(r.mode) as 'benchmark' | 'independent' | 'comparison' | 'continuous',
    modelId: String(r.model_id),
    baselineModelId: r.baseline_model_id ? String(r.baseline_model_id) : null,
    packId: String(r.pack_id),
    packName: String(r.pack_name),
    targetHardware: String(r.target_hardware),
    status: String(r.status) as 'completed' | 'failed',
    overallScore: Number(r.overall_score || 0),
    africanContextScore: Number(r.african_context_score || 0),
    accuracyScore: Number(r.accuracy_score || 0),
    hallucinationScore: Number(r.hallucination_score || 0),
    linguisticScore: Number(r.linguistic_score || 0),
    instructionScore: Number(r.instruction_score || 0),
    avgLatencyMs: Number(r.avg_latency_ms || 0),
    p50LatencyMs: Number(r.p50_latency_ms || 0),
    p95LatencyMs: Number(r.p95_latency_ms || 0),
    p99LatencyMs: Number(r.p99_latency_ms || 0),
    avgTokensPerSec: Number(r.avg_tokens_per_sec || 0),
    totalPromptTokens: Number(r.total_prompt_tokens || 0),
    totalOutputTokens: Number(r.total_output_tokens || 0),
    totalTokens: Number(r.total_tokens || 0),
    estimatedCostUsd: Number(r.estimated_cost_usd || 0),
    costPer1kRequestsUsd: Number(r.cost_per_1k_requests_usd || 0),
    qualityPerDollar: Number(r.quality_per_dollar || 0),
    decisionStatus: String(r.decision_status) as 'approved' | 'conditional' | 'rejected',
    caseResults,
    baselineResults,
    baselineSummary,
    hostSnapshot,
    pipelineId: r.pipeline_id ? String(r.pipeline_id) : null,
    driftDetected: Boolean(r.drift_detected),
    driftDelta: Number(r.drift_delta || 0),
    createdAt: String(r.created_at),
  };
}

function mapEvalPipelineRow(r: any) {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    name: String(r.name),
    modelId: String(r.model_id),
    packId: String(r.pack_id),
    targetHardware: String(r.target_hardware),
    cadence: String(r.cadence) as 'hourly' | 'daily' | 'weekly' | 'on_deploy',
    qualityThreshold: Number(r.quality_threshold || 82),
    maxP95LatencyMs: Number(r.max_p95_latency_ms || 3500),
    maxCostPer1kUsd: Number(r.max_cost_per_1k_usd || 5),
    enabled: Boolean(r.enabled),
    lastRunId: r.last_run_id ? String(r.last_run_id) : null,
    lastRunAt: r.last_run_at ? String(r.last_run_at) : null,
    nextRunAt: r.next_run_at ? String(r.next_run_at) : null,
    lastScore: r.last_score != null ? Number(r.last_score) : null,
    lastP95LatencyMs: r.last_p95_latency_ms != null ? Number(r.last_p95_latency_ms) : null,
    consecutivePasses: Number(r.consecutive_passes || 0),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapEvalAlertRow(r: any) {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    pipelineId: r.pipeline_id ? String(r.pipeline_id) : null,
    pipelineName: r.pipeline_name ? String(r.pipeline_name) : null,
    runId: String(r.run_id),
    severity: String(r.severity) as 'warning' | 'critical',
    metric: String(r.metric),
    baselineValue: Number(r.baseline_value || 0),
    observedValue: Number(r.observed_value || 0),
    thresholdValue: Number(r.threshold_value || 0),
    message: String(r.message),
    acknowledged: Boolean(r.acknowledged),
    createdAt: String(r.created_at),
  };
}

function mapEvalReportRow(r: any) {
  return {
    id: String(r.id),
    reportCode: String(r.report_code),
    userId: String(r.user_id),
    runId: String(r.run_id),
    title: String(r.title),
    organizationName: String(r.organization_name),
    intendedUse: String(r.intended_use),
    jurisdictionCode: String(r.jurisdiction_code),
    modelEvaluated: String(r.model_evaluated),
    decisionVerdict: String(r.decision_verdict) as
      | 'Approved for Production'
      | 'Conditional — Monitor Drift'
      | 'Failed Governance Threshold',
    executiveSummary: String(r.executive_summary),
    overallScore: Number(r.overall_score || 0),
    africanContextScore: Number(r.african_context_score || 0),
    p95LatencyMs: Number(r.p95_latency_ms || 0),
    costPer1kUsd: Number(r.cost_per_1k_usd || 0),
    payloadHash: String(r.payload_hash),
    signatureHmac: String(r.signature_hmac),
    canonicalPayload: String(r.canonical_payload),
    shareToken: r.share_token ? String(r.share_token) : null,
    shareEnabled: Boolean(r.share_enabled),
    verifyUrl: null as string | null,
    verifyCount: Number(r.verify_count || 0),
    lastVerifiedAt: r.last_verified_at ? String(r.last_verified_at) : null,
    issuedAt: String(r.issued_at),
  };
}

export function saveEvalRunRecord(run: {
  id?: string;
  userId: string;
  title: string;
  mode: string;
  modelId: string;
  baselineModelId?: string | null;
  packId: string;
  packName: string;
  targetHardware: string;
  status: 'completed' | 'failed';
  overallScore: number;
  africanContextScore: number;
  accuracyScore: number;
  hallucinationScore: number;
  linguisticScore: number;
  instructionScore: number;
  avgLatencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  p99LatencyMs: number;
  avgTokensPerSec: number;
  totalPromptTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  costPer1kRequestsUsd: number;
  qualityPerDollar: number;
  decisionStatus: 'approved' | 'conditional' | 'rejected';
  caseResults: any[];
  baselineResults?: any[] | null;
  baselineSummary?: any | null;
  hostSnapshot: any;
  pipelineId?: string | null;
  driftDetected?: boolean;
  driftDelta?: number;
}) {
  const id = run.id || crypto.randomUUID();
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO eval_runs (
      id, user_id, title, mode, model_id, baseline_model_id, pack_id, pack_name,
      target_hardware, status, overall_score, african_context_score, accuracy_score,
      hallucination_score, linguistic_score, instruction_score, avg_latency_ms,
      p50_latency_ms, p95_latency_ms, p99_latency_ms, avg_tokens_per_sec,
      total_prompt_tokens, total_output_tokens, total_tokens, estimated_cost_usd,
      cost_per_1k_requests_usd, quality_per_dollar, decision_status, case_results_json,
      baseline_results_json, baseline_summary_json, host_snapshot_json, pipeline_id,
      drift_detected, drift_delta, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    run.userId,
    run.title.slice(0, 180),
    run.mode,
    run.modelId,
    run.baselineModelId || null,
    run.packId,
    run.packName.slice(0, 160),
    run.targetHardware,
    run.status,
    run.overallScore,
    run.africanContextScore,
    run.accuracyScore,
    run.hallucinationScore,
    run.linguisticScore,
    run.instructionScore,
    run.avgLatencyMs,
    run.p50LatencyMs,
    run.p95LatencyMs,
    run.p99LatencyMs,
    run.avgTokensPerSec,
    run.totalPromptTokens,
    run.totalOutputTokens,
    run.totalTokens,
    run.estimatedCostUsd,
    run.costPer1kRequestsUsd,
    run.qualityPerDollar,
    run.decisionStatus,
    JSON.stringify(run.caseResults || []),
    run.baselineResults ? JSON.stringify(run.baselineResults) : null,
    run.baselineSummary ? JSON.stringify(run.baselineSummary) : null,
    JSON.stringify(run.hostSnapshot || {}),
    run.pipelineId || null,
    run.driftDetected ? 1 : 0,
    Number(run.driftDelta || 0),
    createdAt
  );
  return getEvalRunByIdForUser(run.userId, id)!;
}

export function listUserEvalRuns(userId: string, limit = 50) {
  const rows = db
    .prepare('SELECT * FROM eval_runs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(userId, limit) as any[];
  return rows.map(mapEvalRunRow);
}

export function getEvalRunByIdForUser(userId: string, id: string) {
  const row = db.prepare('SELECT * FROM eval_runs WHERE id = ? AND user_id = ?').get(id, userId) as any;
  return row ? mapEvalRunRow(row) : null;
}

export function deleteEvalRunForUser(userId: string, id: string): boolean {
  const res = db.prepare('DELETE FROM eval_runs WHERE id = ? AND user_id = ?').run(id, userId);
  return res.changes > 0;
}

export function listUserEvalPipelines(userId: string) {
  const rows = db
    .prepare('SELECT * FROM eval_pipelines WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId) as any[];
  return rows.map(mapEvalPipelineRow);
}

export function listDueEvalPipelines(limit = 5) {
  const nowIso = new Date().toISOString();
  const rows = db
    .prepare(
      `SELECT * FROM eval_pipelines
       WHERE enabled = 1 AND next_run_at IS NOT NULL AND next_run_at <= ?
       ORDER BY next_run_at ASC LIMIT ?`
    )
    .all(nowIso, limit) as any[];
  return rows.map(mapEvalPipelineRow);
}

export function getEvalPipelineById(userId: string, id: string) {
  const row = db.prepare('SELECT * FROM eval_pipelines WHERE id = ? AND user_id = ?').get(id, userId) as any;
  return row ? mapEvalPipelineRow(row) : null;
}

export function createEvalPipeline(input: {
  userId: string;
  name: string;
  modelId: string;
  packId: string;
  targetHardware: string;
  cadence: 'hourly' | 'daily' | 'weekly' | 'on_deploy';
  qualityThreshold: number;
  maxP95LatencyMs: number;
  maxCostPer1kUsd: number;
}) {
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const nextRunAt = computeNextEvalRunIso(input.cadence);
  db.prepare(
    `INSERT INTO eval_pipelines (
      id, user_id, name, model_id, pack_id, target_hardware, cadence,
      quality_threshold, max_p95_latency_ms, max_cost_per_1k_usd, enabled,
      consecutive_passes, next_run_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?)`
  ).run(
    id,
    input.userId,
    input.name.trim().slice(0, 120) || 'Continuous African Benchmark Gate',
    input.modelId,
    input.packId,
    input.targetHardware,
    input.cadence,
    Math.min(100, Math.max(40, Number(input.qualityThreshold || 82))),
    Math.max(200, Number(input.maxP95LatencyMs || 3500)),
    Math.max(0.05, Number(input.maxCostPer1kUsd || 5)),
    nextRunAt,
    nowIso,
    nowIso
  );
  return getEvalPipelineById(input.userId, id)!;
}

export function updateEvalPipelineStatus(
  userId: string,
  id: string,
  patch: Partial<{
    enabled: boolean;
    cadence: 'hourly' | 'daily' | 'weekly' | 'on_deploy';
    qualityThreshold: number;
    maxP95LatencyMs: number;
    maxCostPer1kUsd: number;
    lastRunId: string;
    lastRunAt: string;
    nextRunAt: string | null;
    lastScore: number;
    lastP95LatencyMs: number;
    consecutivePasses: number;
  }>
) {
  const current = getEvalPipelineById(userId, id);
  if (!current) return null;
  const nowIso = new Date().toISOString();
  const nextCadence = patch.cadence || current.cadence;
  const nextRunAt =
    patch.nextRunAt !== undefined
      ? patch.nextRunAt
      : patch.cadence
      ? computeNextEvalRunIso(nextCadence)
      : current.nextRunAt;

  db.prepare(
    `UPDATE eval_pipelines
     SET enabled = ?, cadence = ?, quality_threshold = ?, max_p95_latency_ms = ?,
         max_cost_per_1k_usd = ?, last_run_id = ?, last_run_at = ?, next_run_at = ?,
         last_score = ?, last_p95_latency_ms = ?, consecutive_passes = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    typeof patch.enabled === 'boolean' ? (patch.enabled ? 1 : 0) : current.enabled ? 1 : 0,
    nextCadence,
    patch.qualityThreshold ?? current.qualityThreshold,
    patch.maxP95LatencyMs ?? current.maxP95LatencyMs,
    patch.maxCostPer1kUsd ?? current.maxCostPer1kUsd,
    patch.lastRunId ?? current.lastRunId,
    patch.lastRunAt ?? current.lastRunAt,
    nextRunAt,
    patch.lastScore ?? current.lastScore,
    patch.lastP95LatencyMs ?? current.lastP95LatencyMs,
    patch.consecutivePasses ?? current.consecutivePasses,
    nowIso,
    id,
    userId
  );
  return getEvalPipelineById(userId, id);
}

export function deleteEvalPipeline(userId: string, id: string): boolean {
  const res = db.prepare('DELETE FROM eval_pipelines WHERE id = ? AND user_id = ?').run(id, userId);
  return res.changes > 0;
}

export function createEvalDriftAlert(input: {
  userId: string;
  pipelineId?: string | null;
  pipelineName?: string | null;
  runId: string;
  severity: 'warning' | 'critical';
  metric: string;
  baselineValue: number;
  observedValue: number;
  thresholdValue: number;
  message: string;
}) {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO eval_alerts (
      id, user_id, pipeline_id, pipeline_name, run_id, severity, metric,
      baseline_value, observed_value, threshold_value, message, acknowledged, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    id,
    input.userId,
    input.pipelineId || null,
    input.pipelineName || null,
    input.runId,
    input.severity,
    input.metric,
    input.baselineValue,
    input.observedValue,
    input.thresholdValue,
    input.message.slice(0, 400),
    createdAt
  );
  return listUserEvalAlerts(input.userId, 50).find((a) => a.id === id)!;
}

export function listUserEvalAlerts(userId: string, limit = 40) {
  const rows = db
    .prepare('SELECT * FROM eval_alerts WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(userId, limit) as any[];
  return rows.map(mapEvalAlertRow);
}

export function acknowledgeEvalAlert(userId: string, alertId: string): boolean {
  const res = db
    .prepare('UPDATE eval_alerts SET acknowledged = 1 WHERE id = ? AND user_id = ?')
    .run(alertId, userId);
  return res.changes > 0;
}

export function createVerifiableEvalReport(input: {
  userId: string;
  runId: string;
  title?: string;
  organizationName: string;
  intendedUse: string;
  jurisdictionCode: string;
  executiveSummary: string;
}) {
  const run = getEvalRunByIdForUser(input.userId, input.runId);
  if (!run) return null;

  const id = crypto.randomUUID();
  const issuedAt = new Date().toISOString();
  const randomDigits = crypto.randomInt(1000, 9999);
  const reportCode = `OLHO-EVAL-${issuedAt.slice(0, 4)}-${randomDigits}`;
  const shareToken = crypto.randomBytes(18).toString('hex');

  const verdict: 'Approved for Production' | 'Conditional — Monitor Drift' | 'Failed Governance Threshold' =
    run.decisionStatus === 'approved'
      ? 'Approved for Production'
      : run.decisionStatus === 'conditional'
      ? 'Conditional — Monitor Drift'
      : 'Failed Governance Threshold';

  const canonicalObj = {
    reportCode,
    issuedAt,
    organizationName: input.organizationName.trim().slice(0, 140) || 'Enterprise Evaluation Committee',
    intendedUse: input.intendedUse.trim().slice(0, 220) || 'Production Multilingual AI Deployment',
    jurisdictionCode: input.jurisdictionCode.trim().toUpperCase().slice(0, 8) || 'NG',
    runId: run.id,
    runCreatedAt: run.createdAt,
    modelEvaluated: run.modelId,
    packId: run.packId,
    packName: run.packName,
    targetHardware: run.targetHardware,
    decisionVerdict: verdict,
    metrics: {
      overallScore: run.overallScore,
      africanContextScore: run.africanContextScore,
      accuracyScore: run.accuracyScore,
      hallucinationScore: run.hallucinationScore,
      linguisticScore: run.linguisticScore,
      instructionScore: run.instructionScore,
      p95LatencyMs: run.p95LatencyMs,
      avgTokensPerSec: run.avgTokensPerSec,
      costPer1kRequestsUsd: run.costPer1kRequestsUsd,
      qualityPerDollar: run.qualityPerDollar,
    },
    caseDigests: run.caseResults.map((c: any) => ({
      caseId: c.caseId,
      language: c.language,
      region: c.region,
      overall: c.scores?.overall,
      latencyMs: c.latencyMs,
      outputSha256: crypto.createHash('sha256').update(String(c.modelOutput || '')).digest('hex'),
    })),
  };

  const canonicalPayload = JSON.stringify(canonicalObj);
  const payloadHash = crypto.createHash('sha256').update(canonicalPayload).digest('hex');
  const signatureHmac = crypto
    .createHmac('sha256', getEvalSigningSecret())
    .update(payloadHash)
    .digest('hex');

  const title =
    (input.title || '').trim().slice(0, 160) ||
    `${run.modelId} Verification Report — ${run.packName}`;

  db.prepare(
    `INSERT INTO eval_reports (
      id, report_code, user_id, run_id, title, organization_name, intended_use,
      jurisdiction_code, model_evaluated, decision_verdict, executive_summary,
      overall_score, african_context_score, p95_latency_ms, cost_per_1k_usd,
      payload_hash, signature_hmac, canonical_payload, share_token, share_enabled,
      verify_count, issued_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?)`
  ).run(
    id,
    reportCode,
    input.userId,
    run.id,
    title,
    canonicalObj.organizationName,
    canonicalObj.intendedUse,
    canonicalObj.jurisdictionCode,
    run.modelId,
    verdict,
    input.executiveSummary.trim().slice(0, 1500),
    run.overallScore,
    run.africanContextScore,
    run.p95LatencyMs,
    run.costPer1kRequestsUsd,
    payloadHash,
    signatureHmac,
    canonicalPayload,
    shareToken,
    issuedAt
  );

  return getEvalReportByIdForUser(input.userId, id);
}

export function listUserEvalReports(userId: string, limit = 40) {
  const rows = db
    .prepare('SELECT * FROM eval_reports WHERE user_id = ? ORDER BY issued_at DESC LIMIT ?')
    .all(userId, limit) as any[];
  return rows.map(mapEvalReportRow);
}

export function getEvalReportByIdForUser(userId: string, id: string) {
  const row = db
    .prepare('SELECT * FROM eval_reports WHERE id = ? AND user_id = ?')
    .get(id, userId) as any;
  return row ? mapEvalReportRow(row) : null;
}

export function updateEvalReportLink(
  userId: string,
  id: string,
  options: { rotate?: boolean; enabled?: boolean }
) {
  const current = getEvalReportByIdForUser(userId, id);
  if (!current) return null;
  const shareToken = options.rotate || !current.shareToken ? crypto.randomBytes(18).toString('hex') : current.shareToken;
  const shareEnabled = typeof options.enabled === 'boolean' ? options.enabled : current.shareEnabled;
  db.prepare('UPDATE eval_reports SET share_token = ?, share_enabled = ? WHERE id = ? AND user_id = ?').run(
    shareToken,
    shareEnabled ? 1 : 0,
    id,
    userId
  );
  return getEvalReportByIdForUser(userId, id);
}

export function deleteEvalReportForUser(userId: string, id: string): boolean {
  const res = db.prepare('DELETE FROM eval_reports WHERE id = ? AND user_id = ?').run(id, userId);
  return res.changes > 0;
}

export function verifyPublicEvalReportByToken(token: string) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return null;
  const row = db
    .prepare('SELECT * FROM eval_reports WHERE share_token = ? AND share_enabled = 1')
    .get(cleanToken) as any;
  if (!row) return null;

  const report = mapEvalReportRow(row);
  const recomputedHash = crypto.createHash('sha256').update(report.canonicalPayload).digest('hex');
  const expectedSig = crypto
    .createHmac('sha256', getEvalSigningSecret())
    .update(recomputedHash)
    .digest('hex');

  const hashMatches = recomputedHash === report.payloadHash;
  const sigMatches =
    expectedSig.length === report.signatureHmac.length &&
    crypto.timingSafeEqual(Buffer.from(expectedSig, 'hex'), Buffer.from(report.signatureHmac, 'hex'));

  const nowIso = new Date().toISOString();
  db.prepare('UPDATE eval_reports SET verify_count = verify_count + 1, last_verified_at = ? WHERE id = ?').run(
    nowIso,
    report.id
  );
  report.verifyCount += 1;
  report.lastVerifiedAt = nowIso;

  const runRow = db.prepare('SELECT * FROM eval_runs WHERE id = ?').get(report.runId) as any;
  const run = runRow ? mapEvalRunRow(runRow) : null;

  return {
    report,
    run,
    verification: {
      integrityVerified: hashMatches && sigMatches,
      hashMatches,
      signatureMatches: sigMatches,
      algorithm: 'SHA-256 + HMAC-SHA256',
      recomputedHash,
      verifiedAt: nowIso,
    },
  };
}

// --- 7-STAGE TRACEABLE RESEARCH PIPELINE PERSISTENCE ---
db.exec(`
  CREATE TABLE IF NOT EXISTS research_pipeline_runs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    question TEXT NOT NULL,
    region TEXT NOT NULL,
    disciplinary_lens TEXT NOT NULL,
    seed_urls_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'running',
    current_stage INTEGER NOT NULL DEFAULT 1,
    error_message TEXT,
    tokens_charged INTEGER NOT NULL DEFAULT 0,
    stages_json TEXT NOT NULL DEFAULT '[]',
    plan_json TEXT,
    search_queries_json TEXT NOT NULL DEFAULT '[]',
    sources_json TEXT NOT NULL DEFAULT '[]',
    evidence_json TEXT NOT NULL DEFAULT '[]',
    agent_findings_json TEXT NOT NULL DEFAULT '[]',
    synthesis_json TEXT,
    final_report_json TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_research_pipeline_runs_user
    ON research_pipeline_runs(user_id, updated_at DESC);
`);

export interface DbResearchPipelineRun {
  id: string;
  userId: string;
  question: string;
  region: string;
  disciplinaryLens: string;
  seedUrls: string[];
  status: 'running' | 'completed' | 'failed';
  currentStage: number;
  errorMessage: string | null;
  tokensCharged: number;
  stages: any[];
  plan: any | null;
  searchQueriesExecuted: string[];
  sources: any[];
  evidence: any[];
  agentFindings: any[];
  synthesis: any | null;
  finalReport: any | null;
  createdAt: string;
  updatedAt: string;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapResearchPipelineRow(row: any): DbResearchPipelineRun {
  return {
    id: row.id,
    userId: row.user_id,
    question: row.question,
    region: row.region,
    disciplinaryLens: row.disciplinary_lens,
    seedUrls: safeJsonParse<string[]>(row.seed_urls_json, []),
    status: row.status,
    currentStage: Number(row.current_stage || 1),
    errorMessage: row.error_message || null,
    tokensCharged: Number(row.tokens_charged || 0),
    stages: safeJsonParse<any[]>(row.stages_json, []),
    plan: safeJsonParse<any | null>(row.plan_json, null),
    searchQueriesExecuted: safeJsonParse<string[]>(row.search_queries_json, []),
    sources: safeJsonParse<any[]>(row.sources_json, []),
    evidence: safeJsonParse<any[]>(row.evidence_json, []),
    agentFindings: safeJsonParse<any[]>(row.agent_findings_json, []),
    synthesis: safeJsonParse<any | null>(row.synthesis_json, null),
    finalReport: safeJsonParse<any | null>(row.final_report_json, null),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function saveResearchPipelineRun(run: DbResearchPipelineRun): DbResearchPipelineRun {
  const nowIso = run.updatedAt || new Date().toISOString();
  const createdAt = run.createdAt || nowIso;
  db.prepare(
    `INSERT INTO research_pipeline_runs (
      id, user_id, question, region, disciplinary_lens, seed_urls_json,
      status, current_stage, error_message, tokens_charged, stages_json,
      plan_json, search_queries_json, sources_json, evidence_json,
      agent_findings_json, synthesis_json, final_report_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      status = excluded.status,
      current_stage = excluded.current_stage,
      error_message = excluded.error_message,
      tokens_charged = excluded.tokens_charged,
      stages_json = excluded.stages_json,
      plan_json = excluded.plan_json,
      search_queries_json = excluded.search_queries_json,
      sources_json = excluded.sources_json,
      evidence_json = excluded.evidence_json,
      agent_findings_json = excluded.agent_findings_json,
      synthesis_json = excluded.synthesis_json,
      final_report_json = excluded.final_report_json,
      updated_at = excluded.updated_at`
  ).run(
    run.id,
    run.userId,
    run.question,
    run.region,
    run.disciplinaryLens,
    JSON.stringify(run.seedUrls || []),
    run.status,
    run.currentStage,
    run.errorMessage || null,
    Number(run.tokensCharged || 0),
    JSON.stringify(run.stages || []),
    run.plan ? JSON.stringify(run.plan) : null,
    JSON.stringify(run.searchQueriesExecuted || []),
    JSON.stringify(run.sources || []),
    JSON.stringify(run.evidence || []),
    JSON.stringify(run.agentFindings || []),
    run.synthesis ? JSON.stringify(run.synthesis) : null,
    run.finalReport ? JSON.stringify(run.finalReport) : null,
    createdAt,
    nowIso
  );
  return getResearchPipelineRunById(run.userId, run.id) || run;
}

export function listUserResearchPipelineRuns(userId: string, limit = 25): DbResearchPipelineRun[] {
  const rows = db
    .prepare('SELECT * FROM research_pipeline_runs WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?')
    .all(userId, limit) as any[];
  return rows.map(mapResearchPipelineRow);
}

export function getResearchPipelineRunById(userId: string, id: string): DbResearchPipelineRun | null {
  const row = db
    .prepare('SELECT * FROM research_pipeline_runs WHERE id = ? AND user_id = ?')
    .get(id, userId) as any;
  return row ? mapResearchPipelineRow(row) : null;
}

export function deleteResearchPipelineRun(userId: string, id: string): boolean {
  const res = db
    .prepare('DELETE FROM research_pipeline_runs WHERE id = ? AND user_id = ?')
    .run(id, userId);
  return res.changes > 0;
}

// --- CONTACT INQUIRIES PERSISTENCE ---
db.exec(`
  CREATE TABLE IF NOT EXISTS contact_inquiries (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    company TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL,
    message TEXT NOT NULL,
    ip_address TEXT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_contact_inquiries_created
    ON contact_inquiries(created_at DESC);
`);

export interface DbContactInquiry {
  id: string;
  name: string;
  company: string;
  email: string;
  message: string;
  createdAt: string;
}

export function createContactInquiry(input: {
  name: string;
  company?: string;
  email: string;
  message: string;
  ipAddress?: string | null;
}): DbContactInquiry {
  const id = `inq_${crypto.randomBytes(8).toString('hex')}`;
  const createdAt = new Date().toISOString();
  const name = input.name.trim().slice(0, 120);
  const company = String(input.company || '').trim().slice(0, 160);
  const email = input.email.trim().slice(0, 160);
  const message = input.message.trim().slice(0, 5000);
  const ip = input.ipAddress ? String(input.ipAddress).slice(0, 80) : null;

  db.prepare(
    `INSERT INTO contact_inquiries (id, name, company, email, message, ip_address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, name, company, email, message, ip, createdAt);

  return { id, name, company, email, message, createdAt };
}

export interface PlatformActivityItem {
  id: string;
  category: 'billing' | 'eval' | 'research' | 'contract' | 'inquiry';
  actor: string;
  action: string;
  timestamp: string;
}

export function listRecentPlatformActivity(limit = 30): PlatformActivityItem[] {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit || 30)));
  const items: PlatformActivityItem[] = [];

  try {
    const txRows = db
      .prepare(
        `SELECT t.id, t.kind, t.description, t.created_at, u.email
         FROM token_transactions t
         LEFT JOIN user_token_accounts u ON u.user_id = t.user_id
         ORDER BY t.created_at DESC
         LIMIT ?`
      )
      .all(safeLimit) as any[];
    for (const r of txRows) {
      items.push({
        id: `tx-${r.id}`,
        category: 'billing',
        actor: r.email || 'Workspace User',
        action: String(r.description || r.kind || 'Token transaction'),
        timestamp: String(r.created_at),
      });
    }
  } catch {
    // ignore missing table
  }

  try {
    const evalRows = db
      .prepare(
        `SELECT id, title, model_id, overall_score, created_at, user_id
         FROM eval_runs
         ORDER BY created_at DESC
         LIMIT ?`
      )
      .all(safeLimit) as any[];
    for (const r of evalRows) {
      items.push({
        id: `eval-${r.id}`,
        category: 'eval',
        actor: String(r.user_id || 'Evaluator'),
        action: `Evaluated ${r.model_id} (${r.overall_score}%): ${r.title}`,
        timestamp: String(r.created_at),
      });
    }
  } catch {
    // ignore
  }

  try {
    const resRows = db
      .prepare(
        `SELECT id, question, status, current_stage, updated_at, user_id
         FROM research_pipeline_runs
         ORDER BY updated_at DESC
         LIMIT ?`
      )
      .all(safeLimit) as any[];
    for (const r of resRows) {
      const q = String(r.question || '').trim();
      const shortQ = q.length > 60 ? `${q.slice(0, 57)}...` : q;
      items.push({
        id: `res-${r.id}`,
        category: 'research',
        actor: String(r.user_id || 'Researcher'),
        action: `Research pipeline (${r.status}, stage ${r.current_stage}/7): ${shortQ}`,
        timestamp: String(r.updated_at),
      });
    }
  } catch {
    // ignore
  }

  try {
    const inqRows = db
      .prepare(
        `SELECT id, name, company, email, created_at
         FROM contact_inquiries
         ORDER BY created_at DESC
         LIMIT ?`
      )
      .all(safeLimit) as any[];
    for (const r of inqRows) {
      items.push({
        id: `inq-${r.id}`,
        category: 'inquiry',
        actor: r.email || r.name || 'Visitor',
        action: `Submitted contact inquiry${r.company ? ` (${r.company})` : ''}`,
        timestamp: String(r.created_at),
      });
    }
  } catch {
    // ignore
  }

  return items
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, safeLimit);
}

