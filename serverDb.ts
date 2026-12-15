import crypto from 'crypto';
import { getSupabaseConfig } from './serverPgWallet.ts';

// --- Runtime Secrets (sourced strictly from environment variables; fail closed when unset) ---
export function getMissingPersistentSecrets(): string[] {
  return ['OLHO_DATA_ENCRYPTION_KEY', 'EVAL_REPORT_SIGNING_SECRET'].filter(
    (k) => !(process.env[k] || '').trim()
  );
}

export function requirePersistentSecret(key: string, envValue?: string): string {
  const fromEnv = (envValue || process.env[key] || '').trim();
  if (!fromEnv) {
    throw Object.assign(
      new Error(`Required security secret ${key} is not configured in environment variables.`),
      { status: 503 }
    );
  }
  return fromEnv;
}

const ENC_PREFIX = 'enc:v1:';

function getDataEncryptionKey(): Buffer {
  const raw = requirePersistentSecret('OLHO_DATA_ENCRYPTION_KEY', process.env.OLHO_DATA_ENCRYPTION_KEY);
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.scryptSync(raw, 'olho-sqlite-at-rest-v1', 32);
}

export function encryptAtRest(plaintext: string): string {
  const value = String(plaintext || '');
  if (!value) return '';
  if (value.startsWith(ENC_PREFIX)) return value;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getDataEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptAtRest(stored: string): string {
  const value = String(stored || '');
  if (!value) return '';
  if (!value.startsWith(ENC_PREFIX)) return value;
  const parts = value.slice(ENC_PREFIX.length).split(':');
  if (parts.length !== 3) return '';
  try {
    const iv = Buffer.from(parts[0], 'base64');
    const tag = Buffer.from(parts[1], 'base64');
    const ciphertext = Buffer.from(parts[2], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getDataEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

// --- Supabase Postgres PostgREST & RPC Transport ---
function requireServiceRoleConfig(): { url: string; serviceRoleKey: string } {
  const { url, serviceRoleKey } = getSupabaseConfig();
  if (!url) {
    throw Object.assign(new Error('SUPABASE_URL is not configured on the server.'), { status: 503 });
  }
  if (!serviceRoleKey) {
    throw Object.assign(
      new Error('SUPABASE_SERVICE_ROLE_KEY is required on the server for Postgres persistence.'),
      { status: 503 }
    );
  }
  return { url, serviceRoleKey };
}

function enc(val: string | number | boolean): string {
  return encodeURIComponent(String(val));
}

function quoteInList(values: string[]): string {
  return values.map((v) => `"${String(v).replace(/"/g, '\\"')}"`).join(',');
}

async function pgRest<T = any>(
  pathWithQuery: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    prefer?: string;
  } = {}
): Promise<T> {
  const { url, serviceRoleKey } = requireServiceRoleConfig();
  const headers: Record<string, string> = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.prefer) {
    headers['Prefer'] = options.prefer;
  }

  const resp = await fetch(`${url}/rest/v1/${pathWithQuery}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const raw = await resp.text();
  let parsed: any = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    parsed = { message: raw };
  }

  if (!resp.ok) {
    const msg = parsed?.message || parsed?.error || parsed?.hint || `Postgres request failed (${resp.status}).`;
    throw Object.assign(new Error(msg), {
      status: resp.status >= 400 && resp.status < 500 ? resp.status : 502,
      code: parsed?.code,
    });
  }

  return parsed as T;
}

async function pgRpc<T = any>(fnName: string, payload: Record<string, any>): Promise<T> {
  const { url, serviceRoleKey } = requireServiceRoleConfig();
  const resp = await fetch(`${url}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    },
    body: JSON.stringify(payload),
  });

  const raw = await resp.text();
  let parsed: any = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    parsed = { message: raw };
  }

  if (!resp.ok) {
    const msg = parsed?.message || parsed?.error || parsed?.hint || `Postgres RPC ${fnName} failed (${resp.status}).`;
    throw Object.assign(new Error(msg), {
      status: resp.status >= 400 && resp.status < 500 ? resp.status : 502,
      code: parsed?.code,
    });
  }

  return parsed as T;
}

function parseMaybeJson<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  if (typeof raw === 'object') {
    return raw as T;
  }
  return fallback;
}

// --- Persistent MeetingBaaS Bots, Logs & Idempotency ---
export async function loadPersistedBots<T>(): Promise<T[]> {
  const rows = await pgRest<Array<{ payload: unknown }>>(
    'meeting_bots?select=payload&order=updated_at.desc&limit=200'
  );
  const out: T[] = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const item = parseMaybeJson<T | null>(r.payload, null);
    if (item) out.push(item);
  }
  return out;
}

export async function persistTrackedBot(botId: string, payload: unknown, updatedAt: string): Promise<void> {
  await pgRest('meeting_bots?on_conflict=bot_id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: {
      bot_id: botId,
      payload,
      updated_at: updatedAt,
    },
  });
}

export async function loadPersistedWebhookLogs<T>(limit = 80): Promise<T[]> {
  const safeLimit = Math.max(1, Math.min(250, Math.floor(Number(limit) || 80)));
  const rows = await pgRest<Array<{ payload: unknown }>>(
    `meeting_webhook_logs?select=payload&order=received_at.desc&limit=${safeLimit}`
  );
  const out: T[] = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const item = parseMaybeJson<T | null>(r.payload, null);
    if (item) out.push(item);
  }
  return out;
}

export async function persistWebhookLog(id: string, receivedAt: string, payload: unknown): Promise<void> {
  await pgRest('meeting_webhook_logs?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: {
      id,
      received_at: receivedAt,
      payload,
    },
  });
  const overflow = await pgRest<Array<{ id: string }>>(
    'meeting_webhook_logs?select=id&order=received_at.desc&offset=250&limit=100'
  ).catch(() => []);
  if (Array.isArray(overflow) && overflow.length > 0) {
    const ids = overflow.map((r) => r.id).filter(Boolean);
    if (ids.length > 0) {
      await pgRest(`meeting_webhook_logs?id=in.(${quoteInList(ids)})`, { method: 'DELETE' }).catch(() => undefined);
    }
  }
}

export async function isWebhookIdProcessed(idempotencyKey: string): Promise<boolean> {
  const rows = await pgRest<Array<{ idempotency_key: string }>>(
    `processed_webhook_ids?select=idempotency_key&idempotency_key=eq.${enc(idempotencyKey)}&limit=1`
  );
  return Array.isArray(rows) && rows.length > 0;
}

export async function markWebhookIdProcessed(idempotencyKey: string): Promise<void> {
  await pgRest('processed_webhook_ids?on_conflict=idempotency_key', {
    method: 'POST',
    prefer: 'resolution=ignore-duplicates,return=minimal',
    body: {
      idempotency_key: idempotencyKey,
      created_at: new Date().toISOString(),
    },
  });
}

// --- Profile Preferences, Glossary, Library & Integrations ---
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

function mapUserPreferencesRow(row: any): UserPreferencesRecord {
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

export async function getOrCreateUserPreferences(userId: string): Promise<UserPreferencesRecord> {
  const existing = await pgRest<any[]>(`user_preferences?user_id=eq.${enc(userId)}&limit=1`);
  if (Array.isArray(existing) && existing[0]) {
    return mapUserPreferencesRow(existing[0]);
  }
  const nowIso = new Date().toISOString();
  const inserted = await pgRest<any[]>('user_preferences?on_conflict=user_id', {
    method: 'POST',
    prefer: 'resolution=ignore-duplicates,return=representation',
    body: {
      user_id: userId,
      default_source_lang: 'en',
      default_target_lang: 'sw',
      default_region: 'General',
      default_tone: 'Business',
      auto_back_translation: true,
      preserve_placeholders: true,
      include_phonetics: true,
      low_balance_alert: 150,
      updated_at: nowIso,
    },
  });
  if (Array.isArray(inserted) && inserted[0]) {
    return mapUserPreferencesRow(inserted[0]);
  }
  const retry = await pgRest<any[]>(`user_preferences?user_id=eq.${enc(userId)}&limit=1`);
  if (Array.isArray(retry) && retry[0]) {
    return mapUserPreferencesRow(retry[0]);
  }
  return {
    userId,
    defaultSourceLang: 'en',
    defaultTargetLang: 'sw',
    defaultRegion: 'General',
    defaultTone: 'Business',
    autoBackTranslation: true,
    preservePlaceholders: true,
    includePhonetics: true,
    lowBalanceAlert: 150,
    updatedAt: nowIso,
  };
}

export async function saveUserPreferences(
  userId: string,
  patch: Partial<Omit<UserPreferencesRecord, 'userId' | 'updatedAt'>>
): Promise<UserPreferencesRecord> {
  const current = await getOrCreateUserPreferences(userId);
  const next = {
    default_source_lang: String(patch.defaultSourceLang ?? current.defaultSourceLang).slice(0, 12),
    default_target_lang: String(patch.defaultTargetLang ?? current.defaultTargetLang).slice(0, 12),
    default_region: String(patch.defaultRegion ?? current.defaultRegion).slice(0, 80),
    default_tone: String(patch.defaultTone ?? current.defaultTone).slice(0, 40),
    auto_back_translation: Boolean(patch.autoBackTranslation ?? current.autoBackTranslation),
    preserve_placeholders: Boolean(patch.preservePlaceholders ?? current.preservePlaceholders),
    include_phonetics: Boolean(patch.includePhonetics ?? current.includePhonetics),
    low_balance_alert: Math.min(1000, Math.max(0, Number(patch.lowBalanceAlert ?? current.lowBalanceAlert) || 0)),
    updated_at: new Date().toISOString(),
  };

  const rows = await pgRest<any[]>(`user_preferences?user_id=eq.${enc(userId)}`, {
    method: 'PATCH',
    prefer: 'return=representation',
    body: next,
  });
  if (Array.isArray(rows) && rows[0]) {
    return mapUserPreferencesRow(rows[0]);
  }
  return getOrCreateUserPreferences(userId);
}

export async function listGlossaryTerms(userId: string): Promise<GlossaryTermRecord[]> {
  const rows = await pgRest<any[]>(
    `user_glossary_terms?user_id=eq.${enc(userId)}&order=created_at.desc&limit=200`
  );
  return (Array.isArray(rows) ? rows : []).map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    source: String(r.source),
    target: String(r.target),
    lockVerbatim: Boolean(r.lock_verbatim),
    notes: String(r.notes || ''),
    createdAt: String(r.created_at),
  }));
}

export async function addGlossaryTerm(
  userId: string,
  input: { source: string; target: string; lockVerbatim: boolean; notes?: string }
): Promise<GlossaryTermRecord> {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const source = input.source.trim().slice(0, 120);
  const target = (input.lockVerbatim ? source : input.target.trim()).slice(0, 120);
  const notes = String(input.notes || '').trim().slice(0, 160);
  await pgRest('user_glossary_terms', {
    method: 'POST',
    prefer: 'return=minimal',
    body: {
      id,
      user_id: userId,
      source,
      target,
      lock_verbatim: Boolean(input.lockVerbatim),
      notes,
      created_at: createdAt,
    },
  });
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

export async function deleteGlossaryTerm(userId: string, id: string): Promise<boolean> {
  const deleted = await pgRest<any[]>(
    `user_glossary_terms?id=eq.${enc(id)}&user_id=eq.${enc(userId)}`,
    { method: 'DELETE', prefer: 'return=representation' }
  );
  return Array.isArray(deleted) && deleted.length > 0;
}

export async function listLibraryBookmarks(userId: string): Promise<string[]> {
  const rows = await pgRest<Array<{ item_key: string }>>(
    `user_library_bookmarks?select=item_key&user_id=eq.${enc(userId)}&order=created_at.desc`
  );
  return (Array.isArray(rows) ? rows : []).map((r) => String(r.item_key));
}

export async function toggleLibraryBookmark(
  userId: string,
  itemKey: string
): Promise<{ saved: boolean; bookmarks: string[] }> {
  const existing = await pgRest<any[]>(
    `user_library_bookmarks?select=item_key&user_id=eq.${enc(userId)}&item_key=eq.${enc(itemKey)}&limit=1`
  );
  if (Array.isArray(existing) && existing.length > 0) {
    await pgRest(`user_library_bookmarks?user_id=eq.${enc(userId)}&item_key=eq.${enc(itemKey)}`, {
      method: 'DELETE',
    });
    return { saved: false, bookmarks: await listLibraryBookmarks(userId) };
  }
  await pgRest('user_library_bookmarks?on_conflict=user_id,item_key', {
    method: 'POST',
    prefer: 'resolution=ignore-duplicates,return=minimal',
    body: {
      user_id: userId,
      item_key: itemKey,
      created_at: new Date().toISOString(),
    },
  });
  return { saved: true, bookmarks: await listLibraryBookmarks(userId) };
}

export async function listCustomLibraryItems(userId: string): Promise<CustomLibraryRecord[]> {
  const rows = await pgRest<any[]>(
    `user_custom_library?user_id=eq.${enc(userId)}&order=created_at.desc&limit=200`
  );
  return (Array.isArray(rows) ? rows : []).map((r) => ({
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

export async function createCustomLibraryItem(
  userId: string,
  input: { type: string; text: string; source: string; target: string; tone?: string; meaning: string; domain?: string }
): Promise<CustomLibraryRecord> {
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
  await pgRest('user_custom_library', {
    method: 'POST',
    prefer: 'return=minimal',
    body: {
      id: item.id,
      user_id: item.userId,
      type: item.type,
      text: item.text,
      source: item.source,
      target: item.target,
      tone: item.tone,
      meaning: item.meaning,
      domain: item.domain,
      created_at: item.createdAt,
    },
  });
  return item;
}

export async function deleteCustomLibraryItem(userId: string, id: string): Promise<boolean> {
  const deleted = await pgRest<any[]>(
    `user_custom_library?id=eq.${enc(id)}&user_id=eq.${enc(userId)}`,
    { method: 'DELETE', prefer: 'return=representation' }
  );
  return Array.isArray(deleted) && deleted.length > 0;
}

// --- Integrations: API Keys, Webhooks, Workspace Connectors, Delivery Logs ---
export async function listApiKeys(userId: string): Promise<IntegrationApiKeyRecord[]> {
  const rows = await pgRest<any[]>(
    `integration_api_keys?select=id,user_id,name,key_prefix,scopes,request_count,last_used_at,created_at&user_id=eq.${enc(userId)}&order=created_at.desc`
  );
  return (Array.isArray(rows) ? rows : []).map((r) => ({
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

export async function createApiKey(
  userId: string,
  email: string | null,
  name: string,
  scopes: string[] = ['translate', 'strategy', 'analyze']
): Promise<{ record: IntegrationApiKeyRecord; rawKey: string }> {
  const rawSecret = crypto.randomBytes(24).toString('hex');
  const rawKey = `olho_live_${rawSecret}`;
  const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
  const keyPrefix = `${rawKey.slice(0, 16)}...${rawKey.slice(-4)}`;
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const cleanName = name.trim().slice(0, 80) || 'Workspace API Key';
  const cleanScopes = (scopes.length > 0 ? scopes : ['translate']).map((s) => s.trim()).filter(Boolean).slice(0, 8);

  await pgRest('integration_api_keys', {
    method: 'POST',
    prefer: 'return=minimal',
    body: {
      id,
      user_id: userId,
      email: email || null,
      name: cleanName,
      key_prefix: keyPrefix,
      key_hash: keyHash,
      scopes: cleanScopes.join(','),
      request_count: 0,
      last_used_at: null,
      created_at: createdAt,
    },
  });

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

export async function verifyApiKey(
  rawKey: string
): Promise<{ userId: string; email: string | null; keyId: string } | null> {
  const clean = (rawKey || '').trim();
  if (!clean.startsWith('olho_live_')) return null;
  const keyHash = crypto.createHash('sha256').update(clean).digest('hex');
  const rows = await pgRest<any[]>(
    `integration_api_keys?select=id,user_id,email&key_hash=eq.${enc(keyHash)}&limit=1`
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) return null;

  await pgRpc('olho_increment_api_key_usage', { p_key_id: String(row.id) }).catch(() => undefined);

  return {
    keyId: String(row.id),
    userId: String(row.user_id),
    email: row.email ? String(row.email) : null,
  };
}

export async function revokeApiKey(userId: string, id: string): Promise<boolean> {
  const deleted = await pgRest<any[]>(
    `integration_api_keys?id=eq.${enc(id)}&user_id=eq.${enc(userId)}`,
    { method: 'DELETE', prefer: 'return=representation' }
  );
  return Array.isArray(deleted) && deleted.length > 0;
}

export async function listIntegrationWebhooks(userId: string): Promise<IntegrationWebhookRecord[]> {
  const rows = await pgRest<any[]>(
    `integration_webhooks?user_id=eq.${enc(userId)}&order=created_at.desc&limit=50`
  );
  return (Array.isArray(rows) ? rows : []).map((r) => {
    let parsedEvents: string[] = [];
    try {
      parsedEvents = JSON.parse(String(r.events || '[]'));
    } catch {
      parsedEvents = [];
    }
    const plainSecret = decryptAtRest(String(r.signing_secret || ''));
    return {
      id: String(r.id),
      userId: String(r.user_id),
      name: String(r.name),
      url: String(r.url),
      events: Array.isArray(parsedEvents) ? parsedEvents : [],
      signingSecretMasked: maskUrlOrSecret(plainSecret),
      enabled: Boolean(r.enabled),
      lastStatus: r.last_status !== null && r.last_status !== undefined ? Number(r.last_status) : null,
      lastTriggeredAt: r.last_triggered_at ? String(r.last_triggered_at) : null,
      createdAt: String(r.created_at),
    };
  });
}

export async function createIntegrationWebhook(
  userId: string,
  input: { name: string; url: string; events: string[] }
): Promise<{ webhook: IntegrationWebhookRecord; signingSecret: string }> {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const signingSecret = `whsec_olho_${crypto.randomBytes(18).toString('hex')}`;
  const encryptedSecret = encryptAtRest(signingSecret);
  const cleanEvents = Array.from(new Set(input.events.map((e) => e.trim()).filter(Boolean))).slice(0, 10);
  const cleanName = input.name.trim().slice(0, 80);
  const cleanUrl = input.url.trim();

  await pgRest('integration_webhooks', {
    method: 'POST',
    prefer: 'return=minimal',
    body: {
      id,
      user_id: userId,
      name: cleanName,
      url: cleanUrl,
      events: JSON.stringify(cleanEvents),
      signing_secret: encryptedSecret,
      enabled: true,
      last_status: null,
      last_triggered_at: null,
      created_at: createdAt,
    },
  });

  return {
    webhook: {
      id,
      userId,
      name: cleanName,
      url: cleanUrl,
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

export async function toggleIntegrationWebhook(userId: string, id: string, enabled: boolean): Promise<boolean> {
  const updated = await pgRest<any[]>(
    `integration_webhooks?id=eq.${enc(id)}&user_id=eq.${enc(userId)}`,
    {
      method: 'PATCH',
      prefer: 'return=representation',
      body: { enabled: Boolean(enabled) },
    }
  );
  return Array.isArray(updated) && updated.length > 0;
}

export async function deleteIntegrationWebhook(userId: string, id: string): Promise<boolean> {
  const deleted = await pgRest<any[]>(
    `integration_webhooks?id=eq.${enc(id)}&user_id=eq.${enc(userId)}`,
    { method: 'DELETE', prefer: 'return=representation' }
  );
  return Array.isArray(deleted) && deleted.length > 0;
}

export async function getRawWebhookForTest(
  userId: string,
  id: string
): Promise<{ id: string; name: string; url: string; signingSecret: string } | null> {
  const rows = await pgRest<any[]>(
    `integration_webhooks?select=id,name,url,signing_secret&id=eq.${enc(id)}&user_id=eq.${enc(userId)}&limit=1`
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) return null;
  const plainSecret = decryptAtRest(String(row.signing_secret || ''));
  return {
    id: String(row.id),
    name: String(row.name),
    url: String(row.url),
    signingSecret: plainSecret,
  };
}

export async function updateWebhookDeliveryStatus(id: string, status: number): Promise<void> {
  await pgRest(`integration_webhooks?id=eq.${enc(id)}`, {
    method: 'PATCH',
    prefer: 'return=minimal',
    body: {
      last_status: status,
      last_triggered_at: new Date().toISOString(),
    },
  });
}

function mapConnectorRow(r: any): IntegrationConnectorRecord {
  const plainWebhookUrl = decryptAtRest(String(r.webhook_url || ''));
  return {
    id: String(r.id),
    userId: String(r.user_id),
    provider: String(r.provider),
    enabled: Boolean(r.enabled),
    workspaceLabel: String(r.workspace_label || ''),
    webhookUrlMasked: maskUrlOrSecret(plainWebhookUrl),
    hasWebhookUrl: Boolean(plainWebhookUrl.trim()),
    defaultTargetLang: String(r.default_target_lang || 'sw'),
    syncMode: String(r.sync_mode || 'manual'),
    lastTestedAt: r.last_tested_at ? String(r.last_tested_at) : null,
    lastStatus: r.last_status ? String(r.last_status) : null,
    updatedAt: String(r.updated_at),
  };
}

export async function listIntegrationConnectors(userId: string): Promise<IntegrationConnectorRecord[]> {
  const rows = await pgRest<any[]>(
    `integration_connectors?user_id=eq.${enc(userId)}&order=updated_at.desc`
  );
  return (Array.isArray(rows) ? rows : []).map(mapConnectorRow);
}

export async function upsertIntegrationConnector(
  userId: string,
  input: {
    provider: string;
    enabled: boolean;
    workspaceLabel?: string;
    webhookUrl?: string;
    defaultTargetLang?: string;
    syncMode?: string;
  }
): Promise<IntegrationConnectorRecord> {
  const nowIso = new Date().toISOString();
  const existingRows = await pgRest<any[]>(
    `integration_connectors?user_id=eq.${enc(userId)}&provider=eq.${enc(input.provider)}&limit=1`
  );
  const existing = Array.isArray(existingRows) ? existingRows[0] : null;

  const existingPlainUrl = existing ? decryptAtRest(String(existing.webhook_url || '')) : '';
  const nextPlainUrl =
    input.webhookUrl !== undefined && input.webhookUrl.trim() !== ''
      ? input.webhookUrl.trim()
      : existingPlainUrl;
  const encryptedWebhookUrl = nextPlainUrl ? encryptAtRest(nextPlainUrl) : '';

  if (existing) {
    const updated = await pgRest<any[]>(
      `integration_connectors?user_id=eq.${enc(userId)}&provider=eq.${enc(input.provider)}`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: {
          enabled: Boolean(input.enabled),
          workspace_label: String(input.workspaceLabel ?? existing.workspace_label).slice(0, 100),
          webhook_url: encryptedWebhookUrl,
          default_target_lang: String(input.defaultTargetLang ?? existing.default_target_lang).slice(0, 12),
          sync_mode: String(input.syncMode ?? existing.sync_mode).slice(0, 32),
          updated_at: nowIso,
        },
      }
    );
    return mapConnectorRow(updated[0] || existing);
  }

  const inserted = await pgRest<any[]>('integration_connectors', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      id: crypto.randomUUID(),
      user_id: userId,
      provider: input.provider,
      enabled: Boolean(input.enabled),
      workspace_label: String(input.workspaceLabel || '').slice(0, 100),
      webhook_url: encryptedWebhookUrl,
      default_target_lang: String(input.defaultTargetLang || 'sw').slice(0, 12),
      sync_mode: String(input.syncMode || 'manual').slice(0, 32),
      last_tested_at: null,
      last_status: null,
      updated_at: nowIso,
    },
  });
  return mapConnectorRow(inserted[0]);
}

export async function getRawConnectorWebhookUrl(userId: string, provider: string): Promise<string | null> {
  const rows = await pgRest<any[]>(
    `integration_connectors?select=webhook_url&user_id=eq.${enc(userId)}&provider=eq.${enc(provider)}&limit=1`
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row?.webhook_url) return null;
  const plain = decryptAtRest(String(row.webhook_url));
  return plain || null;
}

export async function recordConnectorTestStatus(userId: string, provider: string, statusText: string): Promise<void> {
  const nowIso = new Date().toISOString();
  await pgRest(`integration_connectors?user_id=eq.${enc(userId)}&provider=eq.${enc(provider)}`, {
    method: 'PATCH',
    prefer: 'return=minimal',
    body: {
      last_tested_at: nowIso,
      last_status: statusText,
      updated_at: nowIso,
    },
  });
}

export async function appendIntegrationDeliveryLog(entry: {
  userId: string;
  targetType: 'webhook' | 'connector';
  targetName: string;
  event: string;
  statusCode: number | null;
  latencyMs: number | null;
  ok: boolean;
  responseSummary: string;
}): Promise<IntegrationDeliveryLogRecord> {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  await pgRest('integration_delivery_logs', {
    method: 'POST',
    prefer: 'return=minimal',
    body: {
      id,
      user_id: entry.userId,
      target_type: entry.targetType,
      target_name: entry.targetName.slice(0, 80),
      event: entry.event.slice(0, 60),
      status_code: entry.statusCode,
      latency_ms: entry.latencyMs,
      ok: Boolean(entry.ok),
      response_summary: entry.responseSummary.slice(0, 200),
      created_at: createdAt,
    },
  });

  const overflow = await pgRest<Array<{ id: string }>>(
    `integration_delivery_logs?select=id&user_id=eq.${enc(entry.userId)}&order=created_at.desc&offset=80&limit=100`
  ).catch(() => []);
  if (Array.isArray(overflow) && overflow.length > 0) {
    const ids = overflow.map((r) => r.id).filter(Boolean);
    if (ids.length > 0) {
      await pgRest(`integration_delivery_logs?id=in.(${quoteInList(ids)})`, { method: 'DELETE' }).catch(() => undefined);
    }
  }

  return { id, ...entry, createdAt };
}

export async function listIntegrationDeliveryLogs(userId: string, limit = 25): Promise<IntegrationDeliveryLogRecord[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(Number(limit) || 25)));
  const rows = await pgRest<any[]>(
    `integration_delivery_logs?user_id=eq.${enc(userId)}&order=created_at.desc&limit=${safeLimit}`
  );
  return (Array.isArray(rows) ? rows : []).map((r) => ({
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

// --- Contracts (54 African Jurisdictions) ---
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
  signerIp: string | null;
  signerVerified: boolean;
  signerVerifiedAt: string | null;
  signerVerificationMethod: string | null;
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
    | 'otp_sent'
    | 'otp_verified'
    | 'otp_failed'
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
    const parsed = parseMaybeJson<any[]>(r.clauses_json, []);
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
    signerIp: r.signer_ip ? String(r.signer_ip) : null,
    signerVerified: Boolean(r.signer_verified),
    signerVerifiedAt: r.signer_verified_at ? String(r.signer_verified_at) : null,
    signerVerificationMethod: r.signer_verification_method ? String(r.signer_verification_method) : null,
    totalViews: Number(r.total_views || 0),
    uniqueViews: Number(r.unique_views || 0),
    totalReadSeconds: Number(r.total_read_seconds || 0),
    maxScrollPct: Number(r.max_scroll_pct || 0),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapContractEventRow(r: any): DbContractEventRecord {
  const metadata = parseMaybeJson<Record<string, any>>(r.metadata_json, {});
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

export async function recordContractEvent(input: {
  contractId: string;
  eventType: DbContractEventRecord['eventType'];
  actorLabel: string;
  actorEmail?: string | null;
  metadata?: Record<string, any>;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<DbContractEventRecord> {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const metadataJson = JSON.stringify(input.metadata || {});
  const cleanLabel = input.actorLabel.slice(0, 120);
  const cleanEmail = input.actorEmail ? input.actorEmail.slice(0, 160) : null;
  const cleanIp = input.ipAddress ? input.ipAddress.slice(0, 80) : null;
  const cleanUa = input.userAgent ? input.userAgent.slice(0, 240) : null;

  await pgRest('contract_events', {
    method: 'POST',
    prefer: 'return=minimal',
    body: {
      id,
      contract_id: input.contractId,
      event_type: input.eventType,
      actor_label: cleanLabel,
      actor_email: cleanEmail,
      metadata_json: metadataJson,
      ip_address: cleanIp,
      user_agent: cleanUa,
      created_at: createdAt,
    },
  });

  return {
    id,
    contractId: input.contractId,
    eventType: input.eventType,
    actorLabel: cleanLabel,
    actorEmail: cleanEmail,
    metadata: input.metadata || {},
    ipAddress: cleanIp,
    createdAt,
  };
}

export async function listContractEvents(contractId: string, limit = 80): Promise<DbContractEventRecord[]> {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(Number(limit) || 80)));
  const rows = await pgRest<any[]>(
    `contract_events?contract_id=eq.${enc(contractId)}&order=created_at.desc&limit=${safeLimit}`
  );
  return (Array.isArray(rows) ? rows : []).map(mapContractEventRow);
}

export async function listUserContracts(userId: string, box?: string): Promise<DbContractRecord[]> {
  let query = `contracts?user_id=eq.${enc(userId)}`;
  if (box === 'sent') {
    query += `&direction=eq.outbound&status=neq.draft`;
  } else if (box === 'received') {
    query += `&direction=eq.inbound`;
  } else if (box === 'drafts') {
    query += `&status=eq.draft`;
  } else if (box === 'signed') {
    query += `&status=eq.signed`;
  }
  query += '&order=updated_at.desc&limit=200';

  const rows = await pgRest<any[]>(query);
  return (Array.isArray(rows) ? rows : []).map(mapContractRow);
}

export async function getContractByIdForUser(userId: string, contractId: string): Promise<DbContractRecord | null> {
  const rows = await pgRest<any[]>(
    `contracts?id=eq.${enc(contractId)}&user_id=eq.${enc(userId)}&limit=1`
  );
  return Array.isArray(rows) && rows[0] ? mapContractRow(rows[0]) : null;
}

export async function createContractRecord(input: {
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
}): Promise<DbContractRecord> {
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const shareToken = crypto.randomBytes(24).toString('base64url');
  const clauses = Array.isArray(input.clauses) ? input.clauses : [];

  const inserted = await pgRest<any[]>('contracts', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      id,
      user_id: input.userId,
      owner_email: input.ownerEmail || null,
      title: String(input.title || 'Untitled Agreement').trim().slice(0, 180),
      contract_type: String(input.contractType || 'Commercial Agreement').trim().slice(0, 100),
      jurisdiction_code: String(input.jurisdictionCode || 'NG').trim().slice(0, 8),
      jurisdiction_name: String(input.jurisdictionName || 'Nigeria').trim().slice(0, 100),
      governing_law: String(input.governingLaw || '').trim().slice(0, 300),
      language: String(input.language || 'English').trim().slice(0, 60),
      localized_language: null,
      currency: String(input.currency || 'USD').trim().slice(0, 16),
      contract_value: String(input.contractValue || '').trim().slice(0, 80),
      counterparty_name: String(input.counterpartyName || '').trim().slice(0, 140),
      counterparty_email: String(input.counterpartyEmail || '').trim().slice(0, 160),
      status: input.status || 'draft',
      direction: input.direction === 'inbound' ? 'inbound' : 'outbound',
      summary: String(input.summary || '').trim().slice(0, 1500),
      clauses_json: JSON.stringify(clauses),
      body_markdown: String(input.bodyMarkdown || ''),
      localized_title: null,
      localized_body: null,
      share_token: shareToken,
      share_enabled: true,
      total_views: 0,
      unique_views: 0,
      total_read_seconds: 0,
      max_scroll_pct: 0,
      created_at: nowIso,
      updated_at: nowIso,
    },
  });

  await recordContractEvent({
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

  if (Array.isArray(inserted) && inserted[0]) {
    return mapContractRow(inserted[0]);
  }
  return (await getContractByIdForUser(input.userId, id))!;
}

export async function updateContractRecord(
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
): Promise<DbContractRecord | null> {
  const existing = await getContractByIdForUser(userId, contractId);
  if (!existing) return null;

  const nowIso = new Date().toISOString();
  const nextLocLang = patch.localizedLanguage !== undefined ? patch.localizedLanguage : existing.localizedLanguage;
  const nextJurCode =
    patch.jurisdictionCode !== undefined ? String(patch.jurisdictionCode).trim().slice(0, 8) : existing.jurisdictionCode;

  const updatedRows = await pgRest<any[]>(
    `contracts?id=eq.${enc(contractId)}&user_id=eq.${enc(userId)}`,
    {
      method: 'PATCH',
      prefer: 'return=representation',
      body: {
        title: patch.title !== undefined ? String(patch.title).trim().slice(0, 180) : existing.title,
        contract_type:
          patch.contractType !== undefined ? String(patch.contractType).trim().slice(0, 100) : existing.contractType,
        jurisdiction_code: nextJurCode,
        jurisdiction_name:
          patch.jurisdictionName !== undefined
            ? String(patch.jurisdictionName).trim().slice(0, 100)
            : existing.jurisdictionName,
        governing_law:
          patch.governingLaw !== undefined ? String(patch.governingLaw).trim().slice(0, 300) : existing.governingLaw,
        language: patch.language !== undefined ? String(patch.language).trim().slice(0, 60) : existing.language,
        localized_language: nextLocLang,
        currency: patch.currency !== undefined ? String(patch.currency).trim().slice(0, 16) : existing.currency,
        contract_value:
          patch.contractValue !== undefined ? String(patch.contractValue).trim().slice(0, 80) : existing.contractValue,
        counterparty_name:
          patch.counterpartyName !== undefined
            ? String(patch.counterpartyName).trim().slice(0, 140)
            : existing.counterpartyName,
        counterparty_email:
          patch.counterpartyEmail !== undefined
            ? String(patch.counterpartyEmail).trim().slice(0, 160)
            : existing.counterpartyEmail,
        summary: patch.summary !== undefined ? String(patch.summary).trim().slice(0, 1500) : existing.summary,
        clauses_json: JSON.stringify(patch.clauses !== undefined ? patch.clauses : existing.clauses),
        body_markdown: patch.bodyMarkdown !== undefined ? String(patch.bodyMarkdown) : existing.bodyMarkdown,
        localized_title: patch.localizedTitle !== undefined ? patch.localizedTitle : existing.localizedTitle,
        localized_body: patch.localizedBody !== undefined ? patch.localizedBody : existing.localizedBody,
        share_enabled: Boolean(patch.shareEnabled !== undefined ? patch.shareEnabled : existing.shareEnabled),
        updated_at: nowIso,
      },
    }
  );

  await recordContractEvent({
    contractId,
    eventType,
    actorLabel,
    actorEmail: existing.ownerEmail,
    metadata: {
      localizedLanguage: nextLocLang,
      jurisdictionCode: nextJurCode,
    },
  });

  if (Array.isArray(updatedRows) && updatedRows[0]) {
    return mapContractRow(updatedRows[0]);
  }
  return getContractByIdForUser(userId, contractId);
}

export async function deleteContractRecord(userId: string, contractId: string): Promise<boolean> {
  const existing = await getContractByIdForUser(userId, contractId);
  if (!existing) return false;
  await pgRest(`contract_signing_otps?contract_id=eq.${enc(contractId)}`, { method: 'DELETE' }).catch(() => undefined);
  await pgRest(`contract_events?contract_id=eq.${enc(contractId)}`, { method: 'DELETE' }).catch(() => undefined);
  await pgRest(`contract_unique_views?contract_id=eq.${enc(contractId)}`, { method: 'DELETE' }).catch(() => undefined);
  const deleted = await pgRest<any[]>(
    `contracts?id=eq.${enc(contractId)}&user_id=eq.${enc(userId)}`,
    { method: 'DELETE', prefer: 'return=representation' }
  );
  return Array.isArray(deleted) && deleted.length > 0;
}

export async function regenerateContractShareLink(
  userId: string,
  contractId: string,
  options?: { rotate?: boolean; enabled?: boolean }
): Promise<DbContractRecord | null> {
  const existing = await getContractByIdForUser(userId, contractId);
  if (!existing) return null;

  const nextToken =
    options?.rotate || !existing.shareToken ? crypto.randomBytes(24).toString('base64url') : existing.shareToken;
  const nextEnabled = options?.enabled !== undefined ? options.enabled : true;
  const nowIso = new Date().toISOString();

  const updated = await pgRest<any[]>(
    `contracts?id=eq.${enc(contractId)}&user_id=eq.${enc(userId)}`,
    {
      method: 'PATCH',
      prefer: 'return=representation',
      body: {
        share_token: nextToken,
        share_enabled: Boolean(nextEnabled),
        updated_at: nowIso,
      },
    }
  );

  await recordContractEvent({
    contractId,
    eventType: 'link_generated',
    actorLabel: existing.ownerEmail || 'Workspace Owner',
    actorEmail: existing.ownerEmail,
    metadata: { rotated: Boolean(options?.rotate), shareEnabled: nextEnabled },
  });

  if (Array.isArray(updated) && updated[0]) {
    return mapContractRow(updated[0]);
  }
  return getContractByIdForUser(userId, contractId);
}

export async function sendContractToCounterparty(
  userId: string,
  contractId: string,
  recipientName: string,
  recipientEmail: string,
  recipientUserId?: string | null
): Promise<{ contract: DbContractRecord; inboundDeliveredToUserId: string | null } | null> {
  const existing = await getContractByIdForUser(userId, contractId);
  if (!existing) return null;

  const nowIso = new Date().toISOString();
  const shareToken = existing.shareToken || crypto.randomBytes(24).toString('base64url');
  const nextStatus = existing.status === 'signed' ? 'signed' : 'sent';
  const cleanName = recipientName.trim().slice(0, 140) || existing.counterpartyName || 'Counterparty';
  const cleanEmail = recipientEmail.trim().slice(0, 160) || existing.counterpartyEmail;

  await pgRest(`contracts?id=eq.${enc(contractId)}&user_id=eq.${enc(userId)}`, {
    method: 'PATCH',
    prefer: 'return=minimal',
    body: {
      counterparty_name: cleanName,
      counterparty_email: cleanEmail,
      status: nextStatus,
      share_token: shareToken,
      share_enabled: true,
      sent_at: existing.sentAt || nowIso,
      updated_at: nowIso,
    },
  });

  await recordContractEvent({
    contractId,
    eventType: 'sent',
    actorLabel: existing.ownerEmail || 'Sender',
    actorEmail: existing.ownerEmail,
    metadata: { recipientName: cleanName, recipientEmail: cleanEmail },
  });

  let inboundDeliveredToUserId: string | null = null;
  const resolvedRecipientUserId = recipientUserId ? String(recipientUserId).trim() : null;
  if (resolvedRecipientUserId && resolvedRecipientUserId !== userId) {
    const existingInbound = await pgRest<any[]>(
      `contracts?select=id&user_id=eq.${enc(resolvedRecipientUserId)}&share_token=eq.${enc(shareToken)}&direction=eq.inbound&limit=1`
    );

    if (!Array.isArray(existingInbound) || existingInbound.length === 0) {
      const inboundId = crypto.randomUUID();
      await pgRest('contracts', {
        method: 'POST',
        prefer: 'return=minimal',
        body: {
          id: inboundId,
          user_id: resolvedRecipientUserId,
          owner_email: existing.ownerEmail,
          title: existing.title,
          contract_type: existing.contractType,
          jurisdiction_code: existing.jurisdictionCode,
          jurisdiction_name: existing.jurisdictionName,
          governing_law: existing.governingLaw,
          language: existing.language,
          localized_language: existing.localizedLanguage,
          currency: existing.currency,
          contract_value: existing.contractValue,
          counterparty_name: existing.ownerEmail || 'Counterparty Sender',
          counterparty_email: cleanEmail,
          status: 'sent',
          direction: 'inbound',
          summary: existing.summary,
          clauses_json: JSON.stringify(existing.clauses),
          body_markdown: existing.bodyMarkdown,
          localized_title: existing.localizedTitle,
          localized_body: existing.localizedBody,
          share_token: shareToken,
          share_enabled: true,
          sent_at: nowIso,
          total_views: 0,
          unique_views: 0,
          total_read_seconds: 0,
          max_scroll_pct: 0,
          created_at: nowIso,
          updated_at: nowIso,
        },
      });
      await recordContractEvent({
        contractId: inboundId,
        eventType: 'received',
        actorLabel: existing.ownerEmail || 'External Sender',
        actorEmail: existing.ownerEmail,
        metadata: { sourceContractId: contractId },
      });
    }
    inboundDeliveredToUserId = resolvedRecipientUserId;
  }

  return { contract: (await getContractByIdForUser(userId, contractId))!, inboundDeliveredToUserId };
}

export async function receiveContractByTokenIntoInbox(
  userId: string,
  userEmail: string | null,
  token: string
): Promise<DbContractRecord | null> {
  const sourceRows = await pgRest<any[]>(
    `contracts?share_token=eq.${enc(token)}&share_enabled=eq.true&direction=eq.outbound&limit=1`
  );
  const sourceRow = Array.isArray(sourceRows) ? sourceRows[0] : null;
  if (!sourceRow) return null;

  const existingInbound = await pgRest<any[]>(
    `contracts?user_id=eq.${enc(userId)}&share_token=eq.${enc(token)}&direction=eq.inbound&limit=1`
  );
  if (Array.isArray(existingInbound) && existingInbound[0]) {
    return mapContractRow(existingInbound[0]);
  }

  const inboundId = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const inserted = await pgRest<any[]>('contracts', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      id: inboundId,
      user_id: userId,
      owner_email: sourceRow.owner_email || null,
      title: sourceRow.title,
      contract_type: sourceRow.contract_type,
      jurisdiction_code: sourceRow.jurisdiction_code,
      jurisdiction_name: sourceRow.jurisdiction_name,
      governing_law: sourceRow.governing_law,
      language: sourceRow.language,
      localized_language: sourceRow.localized_language,
      currency: sourceRow.currency,
      contract_value: sourceRow.contract_value,
      counterparty_name: sourceRow.owner_email || sourceRow.counterparty_name || 'External Counterparty',
      counterparty_email: userEmail || sourceRow.counterparty_email || '',
      status: sourceRow.status === 'draft' ? 'sent' : sourceRow.status,
      direction: 'inbound',
      summary: sourceRow.summary,
      clauses_json: sourceRow.clauses_json,
      body_markdown: sourceRow.body_markdown,
      localized_title: sourceRow.localized_title,
      localized_body: sourceRow.localized_body,
      share_token: token,
      share_enabled: true,
      sent_at: sourceRow.sent_at || nowIso,
      signed_at: sourceRow.signed_at || null,
      signer_name: sourceRow.signer_name || null,
      signer_title: sourceRow.signer_title || null,
      signer_email: sourceRow.signer_email || null,
      signature_data: sourceRow.signature_data || null,
      signer_ip: sourceRow.signer_ip || null,
      signer_verified: Boolean(sourceRow.signer_verified),
      signer_verified_at: sourceRow.signer_verified_at || null,
      signer_verification_method: sourceRow.signer_verification_method || null,
      total_views: 0,
      unique_views: 0,
      total_read_seconds: 0,
      max_scroll_pct: 0,
      created_at: nowIso,
      updated_at: nowIso,
    },
  });

  await recordContractEvent({
    contractId: inboundId,
    eventType: 'received',
    actorLabel: userEmail || 'Recipient Inbox',
    actorEmail: userEmail,
    metadata: { importedFromToken: true },
  });

  if (Array.isArray(inserted) && inserted[0]) {
    return mapContractRow(inserted[0]);
  }
  return getContractByIdForUser(userId, inboundId);
}

export async function getPublicContractByToken(token: string): Promise<DbContractRecord | null> {
  const clean = (token || '').trim();
  if (!clean) return null;
  const rows = await pgRest<any[]>(
    `contracts?share_token=eq.${enc(clean)}&share_enabled=eq.true&direction=eq.outbound&limit=1`
  );
  if (Array.isArray(rows) && rows[0]) return mapContractRow(rows[0]);
  const fallback = await pgRest<any[]>(
    `contracts?share_token=eq.${enc(clean)}&share_enabled=eq.true&order=created_at.asc&limit=1`
  );
  return Array.isArray(fallback) && fallback[0] ? mapContractRow(fallback[0]) : null;
}

export async function trackPublicContractInteraction(params: {
  token: string;
  eventType: 'link_clicked' | 'viewed' | 'scroll_milestone';
  durationSeconds?: number;
  scrollPct?: number;
  visitorHash?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<DbContractRecord | null> {
  const pub = await getPublicContractByToken(params.token);
  if (!pub) return null;

  const safeDuration = Math.min(3600, Math.max(0, Math.floor(Number(params.durationSeconds) || 0)));
  const safeScroll = Math.min(100, Math.max(0, Math.floor(Number(params.scrollPct) || 0)));

  const isNewUniqueVisitor = await pgRpc<boolean>('olho_track_contract_view', {
    p_share_token: params.token,
    p_contract_id: pub.id,
    p_event_type: params.eventType,
    p_duration_seconds: safeDuration,
    p_scroll_pct: safeScroll,
    p_visitor_hash: params.visitorHash || null,
  });

  await recordContractEvent({
    contractId: pub.id,
    eventType: params.eventType,
    actorLabel: pub.counterpartyName || pub.counterpartyEmail || 'Recipient Viewer',
    actorEmail: pub.counterpartyEmail || null,
    metadata: { durationSeconds: safeDuration, scrollPct: safeScroll, uniqueVisitor: Boolean(isNewUniqueVisitor) },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return getPublicContractByToken(params.token);
}

function hashContractOtp(shareToken: string, signerEmail: string, otpCode: string): string {
  const secret = requirePersistentSecret('EVAL_REPORT_SIGNING_SECRET', process.env.EVAL_REPORT_SIGNING_SECRET);
  return crypto
    .createHmac('sha256', secret)
    .update(`${shareToken}|${signerEmail.toLowerCase()}|${otpCode.trim()}`)
    .digest('hex');
}

function maskEmailForUi(email: string): string {
  const [local, domain] = String(email || '').split('@');
  if (!local || !domain) return 'your email';
  const shown = local.length <= 2 ? `${local[0] || '*'}*` : `${local.slice(0, 2)}${'*'.repeat(Math.min(5, local.length - 2))}`;
  return `${shown}@${domain}`;
}

export async function createContractSigningOtp(params: {
  token: string;
  signerEmail: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<
  | { ok: true; contractTitle: string; signerEmail: string; maskedEmail: string; otpCode: string; expiresInSeconds: number }
  | { ok: false; status: number; error: string }
> {
  const pub = await getPublicContractByToken(params.token);
  if (!pub) {
    return { ok: false, status: 404, error: 'Contract link is invalid or has been disabled.' };
  }
  if (pub.status === 'signed') {
    return { ok: false, status: 409, error: 'This contract has already been executed and signed.' };
  }
  if (pub.status === 'declined') {
    return { ok: false, status: 409, error: 'This contract has been declined and can no longer be signed.' };
  }

  const cleanEmail = String(params.signerEmail || pub.counterpartyEmail || '').trim().slice(0, 160);
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, status: 400, error: 'A valid signer email address is required for verification.' };
  }
  if (pub.counterpartyEmail && pub.counterpartyEmail.trim().toLowerCase() !== cleanEmail.toLowerCase()) {
    return {
      ok: false,
      status: 403,
      error: `Verification code must be sent to the designated counterparty email (${pub.counterpartyEmail}).`,
    };
  }

  const otpCode = String(crypto.randomInt(100000, 1000000));
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const expiresInSeconds = 600;
  const expiresAt = new Date(now + expiresInSeconds * 1000).toISOString();
  const codeHash = hashContractOtp(params.token, cleanEmail, otpCode);
  const otpId = crypto.randomUUID();
  const normalizedEmail = cleanEmail.toLowerCase();

  await pgRest(
    `contract_signing_otps?share_token=eq.${enc(params.token)}&signer_email=eq.${enc(normalizedEmail)}&consumed_at=is.null`,
    {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: { consumed_at: nowIso },
    }
  );

  await pgRest('contract_signing_otps', {
    method: 'POST',
    prefer: 'return=minimal',
    body: {
      id: otpId,
      contract_id: pub.id,
      share_token: params.token,
      signer_email: normalizedEmail,
      code_hash: codeHash,
      expires_at: expiresAt,
      attempts: 0,
      consumed_at: null,
      ip_address: params.ipAddress ? params.ipAddress.slice(0, 80) : null,
      created_at: nowIso,
    },
  });

  await recordContractEvent({
    contractId: pub.id,
    eventType: 'otp_sent',
    actorLabel: pub.counterpartyName || cleanEmail,
    actorEmail: cleanEmail,
    metadata: { maskedEmail: maskEmailForUi(cleanEmail), expiresInSeconds },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return {
    ok: true,
    contractTitle: pub.title,
    signerEmail: cleanEmail,
    maskedEmail: maskEmailForUi(cleanEmail),
    otpCode,
    expiresInSeconds,
  };
}

export async function signPublicContract(params: {
  token: string;
  signerName: string;
  signerTitle?: string;
  signerEmail?: string;
  otpCode?: string;
  signatureData: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<{ ok: true; contract: DbContractRecord } | { ok: false; status: number; error: string }> {
  const pub = await getPublicContractByToken(params.token);
  if (!pub) {
    return { ok: false, status: 404, error: 'Contract link is invalid or has been disabled.' };
  }
  if (pub.status === 'signed') {
    return { ok: false, status: 409, error: 'This contract has already been executed and signed.' };
  }
  if (pub.status === 'declined') {
    return { ok: false, status: 409, error: 'This contract has been declined and can no longer be signed.' };
  }
  const cleanName = String(params.signerName || '').trim().slice(0, 140);
  const cleanTitle = String(params.signerTitle || '').trim().slice(0, 120);
  const cleanEmail = String(params.signerEmail || pub.counterpartyEmail || '').trim().slice(0, 160);
  const cleanOtp = String(params.otpCode || '').trim();
  const cleanSig = String(params.signatureData || '').trim();

  if (!cleanName || !cleanSig) {
    return { ok: false, status: 400, error: 'Signer full name and signature capture are required.' };
  }
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, status: 400, error: 'A valid signer email address is required to execute this contract.' };
  }
  if (pub.counterpartyEmail && pub.counterpartyEmail.trim().toLowerCase() !== cleanEmail.toLowerCase()) {
    return {
      ok: false,
      status: 403,
      error: `Signer email must match the designated counterparty email (${pub.counterpartyEmail}).`,
    };
  }
  if (!/^\d{6}$/.test(cleanOtp)) {
    return { ok: false, status: 400, error: 'Enter the 6-digit verification code sent to your email before signing.' };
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

  const normalizedEmail = cleanEmail.toLowerCase();
  const otpRows = await pgRest<any[]>(
    `contract_signing_otps?share_token=eq.${enc(params.token)}&signer_email=eq.${enc(normalizedEmail)}&consumed_at=is.null&order=created_at.desc&limit=1`
  );
  const otpRow = Array.isArray(otpRows) ? otpRows[0] : null;

  if (!otpRow) {
    return {
      ok: false,
      status: 401,
      error: 'No active email verification code found. Request a new verification code and try again.',
    };
  }

  if (Date.now() > new Date(String(otpRow.expires_at)).getTime()) {
    await pgRest(`contract_signing_otps?id=eq.${enc(otpRow.id)}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: { consumed_at: new Date().toISOString() },
    });
    return { ok: false, status: 401, error: 'Verification code has expired. Request a new code.' };
  }

  if (Number(otpRow.attempts || 0) >= 5) {
    return {
      ok: false,
      status: 429,
      error: 'Too many invalid verification attempts. Please request a fresh verification code.',
    };
  }

  const expectedBuf = Buffer.from(String(otpRow.code_hash), 'hex');
  const candidateBuf = Buffer.from(hashContractOtp(params.token, cleanEmail, cleanOtp), 'hex');
  const codeMatches =
    expectedBuf.length === candidateBuf.length && crypto.timingSafeEqual(expectedBuf, candidateBuf);

  if (!codeMatches) {
    const nextAttempts = Number(otpRow.attempts || 0) + 1;
    await pgRest(`contract_signing_otps?id=eq.${enc(otpRow.id)}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: { attempts: nextAttempts },
    });
    await recordContractEvent({
      contractId: pub.id,
      eventType: 'otp_failed',
      actorLabel: cleanName,
      actorEmail: cleanEmail,
      metadata: { attempts: nextAttempts },
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });
    return { ok: false, status: 401, error: 'Invalid verification code. Please check your email and try again.' };
  }

  const nowIso = new Date().toISOString();
  const consumed = await pgRest<any[]>(
    `contract_signing_otps?id=eq.${enc(otpRow.id)}&consumed_at=is.null`,
    {
      method: 'PATCH',
      prefer: 'return=representation',
      body: { consumed_at: nowIso },
    }
  );
  if (!Array.isArray(consumed) || consumed.length === 0) {
    return { ok: false, status: 409, error: 'This verification code has already been consumed.' };
  }

  const cleanIp = params.ipAddress ? params.ipAddress.slice(0, 80) : null;
  const cleanUa = params.userAgent ? params.userAgent.slice(0, 240) : null;

  const matchingRows = await pgRest<Array<{ id: string }>>(
    `contracts?share_token=eq.${enc(params.token)}&share_enabled=eq.true&status=in.(sent,viewed,draft)`,
    {
      method: 'PATCH',
      prefer: 'return=representation',
      body: {
        status: 'signed',
        signed_at: nowIso,
        signer_name: cleanName,
        signer_title: cleanTitle,
        signer_email: cleanEmail,
        signature_data: cleanSig,
        signer_ip: cleanIp,
        signer_verified: true,
        signer_verified_at: nowIso,
        signer_verification_method: 'email_otp',
        signer_user_agent: cleanUa,
        max_scroll_pct: 100,
        updated_at: nowIso,
      },
    }
  );

  if (!Array.isArray(matchingRows) || matchingRows.length === 0) {
    return {
      ok: false,
      status: 409,
      error: 'This contract has already been executed, declined, or disabled.',
    };
  }

  for (const row of matchingRows) {
    await recordContractEvent({
      contractId: row.id,
      eventType: 'otp_verified',
      actorLabel: cleanName,
      actorEmail: cleanEmail,
      metadata: { method: 'email_otp', verifiedAt: nowIso },
      ipAddress: cleanIp,
      userAgent: cleanUa,
    });

    await recordContractEvent({
      contractId: row.id,
      eventType: 'signed',
      actorLabel: cleanName,
      actorEmail: cleanEmail,
      metadata: {
        signerTitle: cleanTitle || null,
        executedAt: nowIso,
        verifiedByEmailOtp: true,
        verifiedAt: nowIso,
      },
      ipAddress: cleanIp,
      userAgent: cleanUa,
    });
  }

  return { ok: true, contract: (await getPublicContractByToken(params.token))! };
}

export async function declinePublicContract(params: {
  token: string;
  signerName?: string;
  reason?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<{ ok: true; contract: DbContractRecord } | { ok: false; status: number; error: string }> {
  const pub = await getPublicContractByToken(params.token);
  if (!pub) {
    return { ok: false, status: 404, error: 'Contract link is invalid or disabled.' };
  }
  if (pub.status === 'signed') {
    return { ok: false, status: 409, error: 'Signed contracts cannot be declined.' };
  }
  const nowIso = new Date().toISOString();
  const actor = String(params.signerName || pub.counterpartyName || 'Recipient').trim().slice(0, 140);
  const reason = String(params.reason || 'Declined by counterparty').trim().slice(0, 400);

  const matchingRows = await pgRest<Array<{ id: string }>>(
    `contracts?share_token=eq.${enc(params.token)}&share_enabled=eq.true&status=in.(sent,viewed,draft)`,
    {
      method: 'PATCH',
      prefer: 'return=representation',
      body: { status: 'declined', updated_at: nowIso },
    }
  );

  if (!Array.isArray(matchingRows) || matchingRows.length === 0) {
    return {
      ok: false,
      status: 409,
      error: 'This contract has already been signed, declined, or disabled.',
    };
  }

  for (const row of matchingRows) {
    await recordContractEvent({
      contractId: row.id,
      eventType: 'declined',
      actorLabel: actor,
      actorEmail: pub.counterpartyEmail || null,
      metadata: { reason },
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });
  }

  return { ok: true, contract: (await getPublicContractByToken(params.token))! };
}

export async function getContractsAnalytics(userId: string) {
  const contracts = await listUserContracts(userId);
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
    const eventRows = await pgRest<any[]>(
      `contract_events?contract_id=in.(${quoteInList(contractIds)})&order=created_at.desc&limit=40`
    );
    recentEvents = (Array.isArray(eventRows) ? eventRows : []).map((r) => ({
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
function getEvalSigningSecret(): string {
  return requirePersistentSecret('EVAL_REPORT_SIGNING_SECRET', process.env.EVAL_REPORT_SIGNING_SECRET);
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
    caseResults: parseMaybeJson<any[]>(r.case_results_json, []),
    baselineResults: r.baseline_results_json ? parseMaybeJson<any[] | null>(r.baseline_results_json, null) : null,
    baselineSummary: r.baseline_summary_json ? parseMaybeJson<any | null>(r.baseline_summary_json, null) : null,
    hostSnapshot: parseMaybeJson<any>(r.host_snapshot_json, {}),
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

export async function saveEvalRunRecord(run: {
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
  const inserted = await pgRest<any[]>('eval_runs', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      id,
      user_id: run.userId,
      title: run.title.slice(0, 180),
      mode: run.mode,
      model_id: run.modelId,
      baseline_model_id: run.baselineModelId || null,
      pack_id: run.packId,
      pack_name: run.packName.slice(0, 160),
      target_hardware: run.targetHardware,
      status: run.status,
      overall_score: run.overallScore,
      african_context_score: run.africanContextScore,
      accuracy_score: run.accuracyScore,
      hallucination_score: run.hallucinationScore,
      linguistic_score: run.linguisticScore,
      instruction_score: run.instructionScore,
      avg_latency_ms: run.avgLatencyMs,
      p50_latency_ms: run.p50LatencyMs,
      p95_latency_ms: run.p95LatencyMs,
      p99_latency_ms: run.p99LatencyMs,
      avg_tokens_per_sec: run.avgTokensPerSec,
      total_prompt_tokens: run.totalPromptTokens,
      total_output_tokens: run.totalOutputTokens,
      total_tokens: run.totalTokens,
      estimated_cost_usd: run.estimatedCostUsd,
      cost_per_1k_requests_usd: run.costPer1kRequestsUsd,
      quality_per_dollar: run.qualityPerDollar,
      decision_status: run.decisionStatus,
      case_results_json: JSON.stringify(run.caseResults || []),
      baseline_results_json: run.baselineResults ? JSON.stringify(run.baselineResults) : null,
      baseline_summary_json: run.baselineSummary ? JSON.stringify(run.baselineSummary) : null,
      host_snapshot_json: JSON.stringify(run.hostSnapshot || {}),
      pipeline_id: run.pipelineId || null,
      drift_detected: Boolean(run.driftDetected),
      drift_delta: Number(run.driftDelta || 0),
      created_at: createdAt,
    },
  });
  if (Array.isArray(inserted) && inserted[0]) {
    return mapEvalRunRow(inserted[0]);
  }
  return (await getEvalRunByIdForUser(run.userId, id))!;
}

export async function listUserEvalRuns(userId: string, limit = 50) {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(Number(limit) || 50)));
  const rows = await pgRest<any[]>(
    `eval_runs?user_id=eq.${enc(userId)}&order=created_at.desc&limit=${safeLimit}`
  );
  return (Array.isArray(rows) ? rows : []).map(mapEvalRunRow);
}

export async function getEvalRunByIdForUser(userId: string, id: string) {
  const rows = await pgRest<any[]>(
    `eval_runs?id=eq.${enc(id)}&user_id=eq.${enc(userId)}&limit=1`
  );
  return Array.isArray(rows) && rows[0] ? mapEvalRunRow(rows[0]) : null;
}

export async function deleteEvalRunForUser(userId: string, id: string): Promise<boolean> {
  const deleted = await pgRest<any[]>(
    `eval_runs?id=eq.${enc(id)}&user_id=eq.${enc(userId)}`,
    { method: 'DELETE', prefer: 'return=representation' }
  );
  return Array.isArray(deleted) && deleted.length > 0;
}

export async function listUserEvalPipelines(userId: string) {
  const rows = await pgRest<any[]>(
    `eval_pipelines?user_id=eq.${enc(userId)}&order=updated_at.desc`
  );
  return (Array.isArray(rows) ? rows : []).map(mapEvalPipelineRow);
}

export async function listDueEvalPipelines(limit = 5) {
  const nowIso = new Date().toISOString();
  const safeLimit = Math.max(1, Math.min(50, Math.floor(Number(limit) || 5)));
  const rows = await pgRest<any[]>(
    `eval_pipelines?enabled=eq.true&next_run_at=not.is.null&next_run_at=lte.${enc(nowIso)}&order=next_run_at.asc&limit=${safeLimit}`
  );
  return (Array.isArray(rows) ? rows : []).map(mapEvalPipelineRow);
}

export async function getEvalPipelineById(userId: string, id: string) {
  const rows = await pgRest<any[]>(
    `eval_pipelines?id=eq.${enc(id)}&user_id=eq.${enc(userId)}&limit=1`
  );
  return Array.isArray(rows) && rows[0] ? mapEvalPipelineRow(rows[0]) : null;
}

export async function createEvalPipeline(input: {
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
  const inserted = await pgRest<any[]>('eval_pipelines', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      id,
      user_id: input.userId,
      name: input.name.trim().slice(0, 120) || 'Continuous African Benchmark Gate',
      model_id: input.modelId,
      pack_id: input.packId,
      target_hardware: input.targetHardware,
      cadence: input.cadence,
      quality_threshold: Math.min(100, Math.max(40, Number(input.qualityThreshold || 82))),
      max_p95_latency_ms: Math.max(200, Number(input.maxP95LatencyMs || 3500)),
      max_cost_per_1k_usd: Math.max(0.05, Number(input.maxCostPer1kUsd || 5)),
      enabled: true,
      consecutive_passes: 0,
      next_run_at: nextRunAt,
      created_at: nowIso,
      updated_at: nowIso,
    },
  });
  if (Array.isArray(inserted) && inserted[0]) {
    return mapEvalPipelineRow(inserted[0]);
  }
  return (await getEvalPipelineById(input.userId, id))!;
}

export async function updateEvalPipelineStatus(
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
  const current = await getEvalPipelineById(userId, id);
  if (!current) return null;
  const nowIso = new Date().toISOString();
  const nextCadence = patch.cadence || current.cadence;
  const nextRunAt =
    patch.nextRunAt !== undefined
      ? patch.nextRunAt
      : patch.cadence
      ? computeNextEvalRunIso(nextCadence)
      : current.nextRunAt;

  const updated = await pgRest<any[]>(
    `eval_pipelines?id=eq.${enc(id)}&user_id=eq.${enc(userId)}`,
    {
      method: 'PATCH',
      prefer: 'return=representation',
      body: {
        enabled: typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled,
        cadence: nextCadence,
        quality_threshold: patch.qualityThreshold ?? current.qualityThreshold,
        max_p95_latency_ms: patch.maxP95LatencyMs ?? current.maxP95LatencyMs,
        max_cost_per_1k_usd: patch.maxCostPer1kUsd ?? current.maxCostPer1kUsd,
        last_run_id: patch.lastRunId ?? current.lastRunId,
        last_run_at: patch.lastRunAt ?? current.lastRunAt,
        next_run_at: nextRunAt,
        last_score: patch.lastScore ?? current.lastScore,
        last_p95_latency_ms: patch.lastP95LatencyMs ?? current.lastP95LatencyMs,
        consecutive_passes: patch.consecutivePasses ?? current.consecutivePasses,
        updated_at: nowIso,
      },
    }
  );
  return Array.isArray(updated) && updated[0] ? mapEvalPipelineRow(updated[0]) : getEvalPipelineById(userId, id);
}

export async function deleteEvalPipeline(userId: string, id: string): Promise<boolean> {
  const deleted = await pgRest<any[]>(
    `eval_pipelines?id=eq.${enc(id)}&user_id=eq.${enc(userId)}`,
    { method: 'DELETE', prefer: 'return=representation' }
  );
  return Array.isArray(deleted) && deleted.length > 0;
}

export async function createEvalDriftAlert(input: {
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
  const inserted = await pgRest<any[]>('eval_alerts', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      id,
      user_id: input.userId,
      pipeline_id: input.pipelineId || null,
      pipeline_name: input.pipelineName || null,
      run_id: input.runId,
      severity: input.severity,
      metric: input.metric,
      baseline_value: input.baselineValue,
      observed_value: input.observedValue,
      threshold_value: input.thresholdValue,
      message: input.message.slice(0, 400),
      acknowledged: false,
      created_at: createdAt,
    },
  });
  if (Array.isArray(inserted) && inserted[0]) {
    return mapEvalAlertRow(inserted[0]);
  }
  const alerts = await listUserEvalAlerts(input.userId, 50);
  return alerts.find((a) => a.id === id)!;
}

export async function listUserEvalAlerts(userId: string, limit = 40) {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(Number(limit) || 40)));
  const rows = await pgRest<any[]>(
    `eval_alerts?user_id=eq.${enc(userId)}&order=created_at.desc&limit=${safeLimit}`
  );
  return (Array.isArray(rows) ? rows : []).map(mapEvalAlertRow);
}

export async function acknowledgeEvalAlert(userId: string, alertId: string): Promise<boolean> {
  const updated = await pgRest<any[]>(
    `eval_alerts?id=eq.${enc(alertId)}&user_id=eq.${enc(userId)}`,
    {
      method: 'PATCH',
      prefer: 'return=representation',
      body: { acknowledged: true },
    }
  );
  return Array.isArray(updated) && updated.length > 0;
}

export async function createVerifiableEvalReport(input: {
  userId: string;
  runId: string;
  title?: string;
  organizationName: string;
  intendedUse: string;
  jurisdictionCode: string;
  executiveSummary: string;
}) {
  const run = await getEvalRunByIdForUser(input.userId, input.runId);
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

  const inserted = await pgRest<any[]>('eval_reports', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      id,
      report_code: reportCode,
      user_id: input.userId,
      run_id: run.id,
      title,
      organization_name: canonicalObj.organizationName,
      intended_use: canonicalObj.intendedUse,
      jurisdiction_code: canonicalObj.jurisdictionCode,
      model_evaluated: run.modelId,
      decision_verdict: verdict,
      executive_summary: input.executiveSummary.trim().slice(0, 1500),
      overall_score: run.overallScore,
      african_context_score: run.africanContextScore,
      p95_latency_ms: run.p95LatencyMs,
      cost_per_1k_usd: run.costPer1kRequestsUsd,
      payload_hash: payloadHash,
      signature_hmac: signatureHmac,
      canonical_payload: canonicalPayload,
      share_token: shareToken,
      share_enabled: true,
      verify_count: 0,
      issued_at: issuedAt,
    },
  });

  if (Array.isArray(inserted) && inserted[0]) {
    return mapEvalReportRow(inserted[0]);
  }
  return getEvalReportByIdForUser(input.userId, id);
}

export async function listUserEvalReports(userId: string, limit = 40) {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(Number(limit) || 40)));
  const rows = await pgRest<any[]>(
    `eval_reports?user_id=eq.${enc(userId)}&order=issued_at.desc&limit=${safeLimit}`
  );
  return (Array.isArray(rows) ? rows : []).map(mapEvalReportRow);
}

export async function getEvalReportByIdForUser(userId: string, id: string) {
  const rows = await pgRest<any[]>(
    `eval_reports?id=eq.${enc(id)}&user_id=eq.${enc(userId)}&limit=1`
  );
  return Array.isArray(rows) && rows[0] ? mapEvalReportRow(rows[0]) : null;
}

export async function updateEvalReportLink(
  userId: string,
  id: string,
  options: { rotate?: boolean; enabled?: boolean }
) {
  const current = await getEvalReportByIdForUser(userId, id);
  if (!current) return null;
  const shareToken = options.rotate || !current.shareToken ? crypto.randomBytes(18).toString('hex') : current.shareToken;
  const shareEnabled = typeof options.enabled === 'boolean' ? options.enabled : current.shareEnabled;
  const updated = await pgRest<any[]>(
    `eval_reports?id=eq.${enc(id)}&user_id=eq.${enc(userId)}`,
    {
      method: 'PATCH',
      prefer: 'return=representation',
      body: {
        share_token: shareToken,
        share_enabled: Boolean(shareEnabled),
      },
    }
  );
  return Array.isArray(updated) && updated[0] ? mapEvalReportRow(updated[0]) : getEvalReportByIdForUser(userId, id);
}

export async function deleteEvalReportForUser(userId: string, id: string): Promise<boolean> {
  const deleted = await pgRest<any[]>(
    `eval_reports?id=eq.${enc(id)}&user_id=eq.${enc(userId)}`,
    { method: 'DELETE', prefer: 'return=representation' }
  );
  return Array.isArray(deleted) && deleted.length > 0;
}

export async function verifyPublicEvalReportByToken(token: string) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return null;
  const rows = await pgRest<any[]>(
    `eval_reports?share_token=eq.${enc(cleanToken)}&share_enabled=eq.true&limit=1`
  );
  const row = Array.isArray(rows) ? rows[0] : null;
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

  const verifiedAt = await pgRpc<string>('olho_increment_eval_report_verify', { p_report_id: report.id }).catch(
    () => new Date().toISOString()
  );
  report.verifyCount += 1;
  report.lastVerifiedAt = typeof verifiedAt === 'string' && verifiedAt ? verifiedAt : new Date().toISOString();

  const runRows = await pgRest<any[]>(`eval_runs?id=eq.${enc(report.runId)}&limit=1`);
  const run = Array.isArray(runRows) && runRows[0] ? mapEvalRunRow(runRows[0]) : null;

  return {
    report,
    run,
    verification: {
      integrityVerified: hashMatches && sigMatches,
      hashMatches,
      signatureMatches: sigMatches,
      algorithm: 'SHA-256 + HMAC-SHA256',
      recomputedHash,
      verifiedAt: report.lastVerifiedAt,
    },
  };
}

// --- 7-STAGE TRACEABLE RESEARCH PIPELINE PERSISTENCE ---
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

function mapResearchPipelineRow(row: any): DbResearchPipelineRun {
  return {
    id: row.id,
    userId: row.user_id,
    question: row.question,
    region: row.region,
    disciplinaryLens: row.disciplinary_lens,
    seedUrls: parseMaybeJson<string[]>(row.seed_urls_json, []),
    status: row.status,
    currentStage: Number(row.current_stage || 1),
    errorMessage: row.error_message || null,
    tokensCharged: Number(row.tokens_charged || 0),
    stages: parseMaybeJson<any[]>(row.stages_json, []),
    plan: parseMaybeJson<any | null>(row.plan_json, null),
    searchQueriesExecuted: parseMaybeJson<string[]>(row.search_queries_json, []),
    sources: parseMaybeJson<any[]>(row.sources_json, []),
    evidence: parseMaybeJson<any[]>(row.evidence_json, []),
    agentFindings: parseMaybeJson<any[]>(row.agent_findings_json, []),
    synthesis: parseMaybeJson<any | null>(row.synthesis_json, null),
    finalReport: parseMaybeJson<any | null>(row.final_report_json, null),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function saveResearchPipelineRun(run: DbResearchPipelineRun): Promise<DbResearchPipelineRun> {
  const nowIso = run.updatedAt || new Date().toISOString();
  const createdAt = run.createdAt || nowIso;
  const rows = await pgRest<any[]>('research_pipeline_runs?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=representation',
    body: {
      id: run.id,
      user_id: run.userId,
      question: run.question,
      region: run.region,
      disciplinary_lens: run.disciplinaryLens,
      seed_urls_json: JSON.stringify(run.seedUrls || []),
      status: run.status,
      current_stage: run.currentStage,
      error_message: run.errorMessage || null,
      tokens_charged: Number(run.tokensCharged || 0),
      stages_json: JSON.stringify(run.stages || []),
      plan_json: run.plan ? JSON.stringify(run.plan) : null,
      search_queries_json: JSON.stringify(run.searchQueriesExecuted || []),
      sources_json: JSON.stringify(run.sources || []),
      evidence_json: JSON.stringify(run.evidence || []),
      agent_findings_json: JSON.stringify(run.agentFindings || []),
      synthesis_json: run.synthesis ? JSON.stringify(run.synthesis) : null,
      final_report_json: run.finalReport ? JSON.stringify(run.finalReport) : null,
      created_at: createdAt,
      updated_at: nowIso,
    },
  });
  if (Array.isArray(rows) && rows[0]) {
    return mapResearchPipelineRow(rows[0]);
  }
  return (await getResearchPipelineRunById(run.userId, run.id)) || run;
}

export async function listUserResearchPipelineRuns(userId: string, limit = 25): Promise<DbResearchPipelineRun[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(Number(limit) || 25)));
  const rows = await pgRest<any[]>(
    `research_pipeline_runs?user_id=eq.${enc(userId)}&order=updated_at.desc&limit=${safeLimit}`
  );
  return (Array.isArray(rows) ? rows : []).map(mapResearchPipelineRow);
}

export async function getResearchPipelineRunById(userId: string, id: string): Promise<DbResearchPipelineRun | null> {
  const rows = await pgRest<any[]>(
    `research_pipeline_runs?id=eq.${enc(id)}&user_id=eq.${enc(userId)}&limit=1`
  );
  return Array.isArray(rows) && rows[0] ? mapResearchPipelineRow(rows[0]) : null;
}

export async function deleteResearchPipelineRun(userId: string, id: string): Promise<boolean> {
  const deleted = await pgRest<any[]>(
    `research_pipeline_runs?id=eq.${enc(id)}&user_id=eq.${enc(userId)}`,
    { method: 'DELETE', prefer: 'return=representation' }
  );
  return Array.isArray(deleted) && deleted.length > 0;
}

// --- CONTACT INQUIRIES PERSISTENCE ---
export interface DbContactInquiry {
  id: string;
  name: string;
  company: string;
  email: string;
  message: string;
  createdAt: string;
}

export async function createContactInquiry(input: {
  name: string;
  company?: string;
  email: string;
  message: string;
  ipAddress?: string | null;
}): Promise<DbContactInquiry> {
  const id = `inq_${crypto.randomBytes(8).toString('hex')}`;
  const createdAt = new Date().toISOString();
  const name = input.name.trim().slice(0, 120);
  const company = String(input.company || '').trim().slice(0, 160);
  const email = input.email.trim().slice(0, 160);
  const message = input.message.trim().slice(0, 5000);
  const ip = input.ipAddress ? String(input.ipAddress).slice(0, 80) : null;

  await pgRest('contact_inquiries', {
    method: 'POST',
    prefer: 'return=minimal',
    body: {
      id,
      name,
      company,
      email,
      message,
      ip_address: ip,
      created_at: createdAt,
    },
  });

  return { id, name, company, email, message, createdAt };
}

export interface PlatformActivityItem {
  id: string;
  category: 'billing' | 'eval' | 'research' | 'contract' | 'inquiry';
  actor: string;
  action: string;
  timestamp: string;
}

export async function listRecentPlatformActivity(limit = 30): Promise<PlatformActivityItem[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit || 30)));
  const items: PlatformActivityItem[] = [];

  const [evalRows, resRows, inqRows] = await Promise.all([
    pgRest<any[]>(
      `eval_runs?select=id,title,model_id,overall_score,created_at,user_id&order=created_at.desc&limit=${safeLimit}`
    ).catch(() => []),
    pgRest<any[]>(
      `research_pipeline_runs?select=id,question,status,current_stage,updated_at,user_id&order=updated_at.desc&limit=${safeLimit}`
    ).catch(() => []),
    pgRest<any[]>(
      `contact_inquiries?select=id,name,company,email,created_at&order=created_at.desc&limit=${safeLimit}`
    ).catch(() => []),
  ]);

  for (const r of Array.isArray(evalRows) ? evalRows : []) {
    items.push({
      id: `eval-${r.id}`,
      category: 'eval',
      actor: String(r.user_id || 'Evaluator'),
      action: `Evaluated ${r.model_id} (${r.overall_score}%): ${r.title}`,
      timestamp: String(r.created_at),
    });
  }

  for (const r of Array.isArray(resRows) ? resRows : []) {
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

  for (const r of Array.isArray(inqRows) ? inqRows : []) {
    items.push({
      id: `inq-${r.id}`,
      category: 'inquiry',
      actor: r.email || r.name || 'Visitor',
      action: `Submitted contact inquiry${r.company ? ` (${r.company})` : ''}`,
      timestamp: String(r.created_at),
    });
  }

  return items
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, safeLimit);
}

// --- Shared Postgres-Backed Rate Limiting (with degraded local fallback when DB/RPC unavailable) ---
const fallbackRateLimitWindows = new Map<string, number[]>();
let warnedSharedRateLimitFallback = false;

function checkFallbackLocalRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  const recent = (fallbackRateLimitWindows.get(bucketKey) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxRequests) {
    fallbackRateLimitWindows.set(bucketKey, recent);
    const oldest = recent[0] ?? now;
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)),
    };
  }
  recent.push(now);
  fallbackRateLimitWindows.set(bucketKey, recent);
  if (fallbackRateLimitWindows.size > 5000) {
    for (const [k, list] of fallbackRateLimitWindows.entries()) {
      if (list.every((ts) => now - ts >= windowMs)) fallbackRateLimitWindows.delete(k);
    }
  }
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - recent.length),
    retryAfterSeconds: 0,
  };
}

export async function checkSharedRateLimit(
  bucket: string,
  keyPart: string,
  maxRequests: number,
  windowMs: number
): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
  const bucketKey = `${bucket}:${keyPart}`.slice(0, 240);
  try {
    const res = await pgRpc<{
      allowed?: boolean;
      remaining?: number;
      retryAfterSeconds?: number;
    }>('olho_check_rate_limit', {
      p_bucket_key: bucketKey,
      p_max_requests: maxRequests,
      p_window_ms: windowMs,
    });
    if (res && typeof res.allowed === 'boolean') {
      return {
        allowed: res.allowed,
        remaining: Math.max(0, Number(res.remaining ?? 0)),
        retryAfterSeconds: Math.max(0, Number(res.retryAfterSeconds ?? 0)),
      };
    }
  } catch (err: any) {
    if (!warnedSharedRateLimitFallback) {
      warnedSharedRateLimitFallback = true;
      console.warn(
        '[RateLimit] Shared Postgres rate-limit RPC unavailable; using process-local fallback:',
        err?.message || err
      );
    }
  }
  return checkFallbackLocalRateLimit(bucketKey, maxRequests, windowMs);
}

