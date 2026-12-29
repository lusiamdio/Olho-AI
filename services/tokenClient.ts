import { supabase, isSupabaseConfigured } from '../supabaseClient';
import { solvePowChallenge } from '../utils/pow';
import type {
  BillingConfig,
  TokenTransaction,
  TokenWallet,
  EvalRunRecord,
  EvalVerifiableReport,
} from '../types';

let cachedAccessToken: string | null = null;
let sessionInitialized = false;

const walletListeners = new Set<() => void>();
const insufficientTokenListeners = new Set<(info: InsufficientTokensEvent) => void>();

export interface InsufficientTokensEvent {
  message: string;
  tokensRequired?: number;
  wallet?: TokenWallet;
}

const initPromise = supabase.auth
  .getSession()
  .then(({ data }) => {
    cachedAccessToken = data.session?.access_token ?? null;
    sessionInitialized = true;
  })
  .catch(() => {
    sessionInitialized = true;
  });

supabase.auth.onAuthStateChange((_event, session) => {
  cachedAccessToken = session?.access_token ?? null;
  sessionInitialized = true;
  notifyWalletChanged();
});

export function onWalletChanged(listener: () => void): () => void {
  walletListeners.add(listener);
  return () => walletListeners.delete(listener);
}

export function notifyWalletChanged() {
  for (const cb of walletListeners) {
    try {
      cb();
    } catch {
      // ignore listener errors
    }
  }
}

export function onInsufficientTokens(listener: (info: InsufficientTokensEvent) => void): () => void {
  insufficientTokenListeners.add(listener);
  return () => insufficientTokenListeners.delete(listener);
}

export function emitInsufficientTokens(info: InsufficientTokensEvent) {
  for (const cb of insufficientTokenListeners) {
    try {
      cb(info);
    } catch {
      // ignore listener errors
    }
  }
}

export async function getAccessToken(): Promise<string | null> {
  if (!sessionInitialized) {
    await initPromise;
  }
  if (cachedAccessToken) return cachedAccessToken;
  try {
    const { data } = await supabase.auth.getSession();
    cachedAccessToken = data.session?.access_token ?? null;
  } catch {
    // ignore
  }
  return cachedAccessToken;
}

export async function getAuthHeaders(): Promise<Record<string, string>> {
  const token = await getAccessToken();
  if (token) {
    return { Authorization: `Bearer ${token}` };
  }
  return {};
}

export async function getWsAuthQueryParams(): Promise<string> {
  const token = await getAccessToken();
  if (token) {
    return `authToken=${encodeURIComponent(token)}`;
  }
  return '';
}

export async function safeParseJson<T = Record<string, any>>(resp: Response): Promise<T> {
  const raw = await resp.text();
  const trimmed = raw.trim();
  if (!trimmed) return { _isEmpty: true } as unknown as T;
  if (trimmed.startsWith('<') || /^<!doctype\s+html/i.test(trimmed) || /^<html/i.test(trimmed)) {
    const titleMatch = trimmed.match(/<title[^>]*>([^<]+)<\/title>/i);
    const h1Match = trimmed.match(/<h1[^>]*>([^<]+)<\/h1>/i);
    const detail = (h1Match?.[1] || titleMatch?.[1] || '').trim();
    let reqPath = '';
    if (resp.url) {
      try {
        reqPath = new URL(resp.url).pathname;
      } catch {
        reqPath = '';
      }
    }
    const target = reqPath ? ` for ${reqPath}` : '';
    return {
      error: detail
        ? `Server returned an HTML response instead of JSON (HTTP ${resp.status || 502}${target}: ${detail}).`
        : `Server returned an HTML response instead of JSON (HTTP ${resp.status || 502}${target}). Please retry or refresh.`,
      _convertedFromHtml: true,
    } as unknown as T;
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    return {
      error: `Invalid JSON response from server (HTTP ${resp.status || 502}).`,
      rawPreview: trimmed.slice(0, 160),
      _isNonJson: true,
    } as unknown as T;
  }
}

function isMissingAuthProxyRoute(resp: Response, data: any): boolean {
  if (resp.status === 404) {
    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    return (
      data?._convertedFromHtml === true ||
      data?._isNonJson === true ||
      data?._isEmpty === true ||
      !contentType.includes('application/json')
    );
  }
  return resp.status === 200 && data?._convertedFromHtml === true;
}

export async function authorizedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const authHeaders = await getAuthHeaders();
  const mergedHeaders = new Headers(init.headers || {});
  for (const [k, v] of Object.entries(authHeaders)) {
    if (!mergedHeaders.has(k)) {
      mergedHeaders.set(k, v);
    }
  }

  const response = await fetch(input, {
    ...init,
    headers: mergedHeaders,
  });

  if (response.headers.has('X-Olho-Tokens-Remaining') || response.headers.has('X-Olho-Tokens-Charged')) {
    notifyWalletChanged();
  }

  if (response.status === 402) {
    try {
      const data = await safeParseJson<any>(response.clone());
      emitInsufficientTokens({
        message: data?.error || 'Insufficient tokens. Purchase more tokens ($0.89 per 100 tokens) to continue.',
        tokensRequired: data?.tokensRequired,
        wallet: data?.wallet,
      });
      notifyWalletChanged();
    } catch {
      emitInsufficientTokens({
        message: 'Insufficient tokens. Purchase more tokens ($0.89 per 100 tokens) to continue.',
      });
    }
  }

  return response;
}

export function estimateTranslationTokens(charLength: number, attachmentsCount = 0): number {
  return Math.max(3, 3 + Math.floor(Math.max(0, charLength) / 800) + Math.max(0, attachmentsCount) * 2);
}

export async function fetchBillingConfig(): Promise<BillingConfig> {
  const resp = await fetch('/api/billing/config');
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) {
    throw new Error(data?.error || 'Failed to load billing configuration.');
  }
  return data as BillingConfig;
}

export interface AuthSessionTokens {
  access_token: string;
  refresh_token: string;
}

export async function authSignIn(
  email: string,
  password: string
): Promise<{ session: AuthSessionTokens; user: any }> {
  const resp = await fetch('/api/auth/signin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await safeParseJson<any>(resp);
  if (isMissingAuthProxyRoute(resp, data)) {
    if (!isSupabaseConfigured) {
      throw new Error(
        'Backend route /api/auth/signin was not found (HTTP 404). Deploy the full-stack server (npm start) or configure Supabase client variables (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY).'
      );
    }
    const { data: sbData, error: sbError } = await supabase.auth.signInWithPassword({ email, password });
    if (sbError || !sbData.session?.access_token || !sbData.session?.refresh_token) {
      throw new Error(sbError?.message || 'Invalid login credentials.');
    }
    return {
      session: {
        access_token: sbData.session.access_token,
        refresh_token: sbData.session.refresh_token,
      },
      user: sbData.user || null,
    };
  }
  if (!resp.ok || !data?.session?.access_token) {
    throw new Error(data?.error || 'Invalid login credentials.');
  }
  return data;
}

export async function authSignUp(payload: {
  email: string;
  password: string;
  name?: string;
  companyName?: string;
  jobRole?: string;
  phone?: string;
  country?: string;
  companyAddress?: string;
}): Promise<{ session: AuthSessionTokens | null; user: any; needsConfirmation: boolean }> {
  const resp = await fetch('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await safeParseJson<any>(resp);
  if (isMissingAuthProxyRoute(resp, data)) {
    if (!isSupabaseConfigured) {
      throw new Error(
        'Backend route /api/auth/signup was not found (HTTP 404). Deploy the full-stack server (npm start) or configure Supabase client variables (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY).'
      );
    }
    const { data: sbData, error: sbError } = await supabase.auth.signUp({
      email: payload.email.trim().toLowerCase(),
      password: payload.password,
      options: {
        emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
        data: {
          name: (payload.name || '').trim().slice(0, 120),
          profession: (payload.jobRole || '').trim().slice(0, 120),
          company_name: (payload.companyName || '').trim().slice(0, 140),
          job_role: (payload.jobRole || '').trim().slice(0, 120),
          phone: (payload.phone || '').trim().slice(0, 40),
          country: (payload.country || '').trim().slice(0, 80),
          company_address: (payload.companyAddress || '').trim().slice(0, 200),
        },
      },
    });
    if (sbError) {
      throw new Error(sbError.message || 'Unable to create account.');
    }
    const hasSession = Boolean(sbData.session?.access_token && sbData.session?.refresh_token);
    return {
      session: hasSession
        ? { access_token: sbData.session!.access_token, refresh_token: sbData.session!.refresh_token }
        : null,
      user: sbData.user || null,
      needsConfirmation: !hasSession,
    };
  }
  if (!resp.ok) {
    throw new Error(data?.error || 'Unable to create account.');
  }
  return data;
}

export async function authResetPassword(email: string): Promise<void> {
  const resp = await fetch('/api/auth/reset-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  const data = await safeParseJson<any>(resp);
  if (isMissingAuthProxyRoute(resp, data)) {
    if (!isSupabaseConfigured) {
      throw new Error(
        'Backend route /api/auth/reset-password was not found (HTTP 404). Deploy the full-stack server (npm start) or configure Supabase client variables (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY).'
      );
    }
    const { error: sbError } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
    });
    if (sbError) {
      throw new Error(sbError.message || 'Unable to send password reset email.');
    }
    return;
  }
  if (!resp.ok) {
    throw new Error(data?.error || 'Unable to send password reset email.');
  }
}

export interface AdminDirectoryUser {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  plan: string;
}

export async function fetchAdminUsers(): Promise<AdminDirectoryUser[]> {
  const resp = await authorizedFetch('/api/admin/users');
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) {
    throw new Error(data?.error || 'Failed to load user directory.');
  }
  return data.users || [];
}

export async function updateAdminUserRole(
  userId: string,
  role: 'user' | 'admin'
): Promise<AdminDirectoryUser[]> {
  const resp = await authorizedFetch(`/api/admin/users/${encodeURIComponent(userId)}/role`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role }),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) {
    throw new Error(data?.error || 'Failed to update user role.');
  }
  return data.users || [];
}

export async function fetchWallet(limit = 50): Promise<{ wallet: TokenWallet; transactions: TokenTransaction[] }> {
  const resp = await authorizedFetch(`/api/billing/wallet?limit=${encodeURIComponent(String(limit))}`);
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) {
    throw new Error(data?.error || 'Failed to load token wallet.');
  }
  return data as { wallet: TokenWallet; transactions: TokenTransaction[] };
}

export async function createStripeCheckout(packs: number): Promise<{
  url: string;
  sessionId: string;
  packs: number;
  tokens: number;
  amountUsdCents: number;
}> {
  const resp = await authorizedFetch('/api/billing/stripe/create-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ packs }),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) {
    throw new Error(data?.error || 'Unable to start Stripe checkout.');
  }
  return data;
}

export async function verifyStripeSession(sessionId: string): Promise<{
  ok: boolean;
  alreadyProcessed: boolean;
  tokensAdded: number;
  wallet: TokenWallet;
}> {
  const resp = await authorizedFetch('/api/billing/stripe/verify-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId }),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) {
    throw new Error(data?.error || 'Unable to verify Stripe payment.');
  }
  notifyWalletChanged();
  return data;
}

// --- Profile Preferences, Glossary & Account Export ---
import type {
  UserPreferences,
  UserGlossaryTerm,
  CustomLibraryEntry,
  IntegrationApiKey,
  IntegrationWebhook,
  IntegrationConnector,
  IntegrationDeliveryLog,
  ContractRecord,
  ContractClause,
  ContractInteractionEvent,
  ContractAnalyticsResponse,
} from '../types';

export async function fetchProfilePreferences(): Promise<{ preferences: UserPreferences; glossary: UserGlossaryTerm[] }> {
  const resp = await authorizedFetch('/api/profile/preferences');
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to load preferences.');
  return data;
}

export async function saveProfilePreferences(
  patch: Partial<Omit<UserPreferences, 'userId' | 'updatedAt'>>
): Promise<UserPreferences> {
  const resp = await authorizedFetch('/api/profile/preferences', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to save preferences.');
  return data.preferences;
}

export async function addProfileGlossaryTerm(input: {
  source: string;
  target: string;
  lockVerbatim: boolean;
  notes?: string;
}): Promise<UserGlossaryTerm> {
  const resp = await authorizedFetch('/api/profile/glossary', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to add glossary term.');
  return data.term;
}

export async function deleteProfileGlossaryTerm(id: string): Promise<void> {
  const resp = await authorizedFetch(`/api/profile/glossary/${encodeURIComponent(id)}`, { method: 'DELETE' });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to delete glossary term.');
}

export async function exportProfileAccountData(): Promise<any> {
  const resp = await authorizedFetch('/api/profile/export');
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to export account data.');
  return data;
}

// --- Enriched Library Workspace ---
export async function fetchLibraryWorkspace(): Promise<{ bookmarks: string[]; customItems: CustomLibraryEntry[] }> {
  const resp = await authorizedFetch('/api/library/workspace');
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to load library workspace.');
  return data;
}

export async function toggleLibraryBookmark(itemKey: string): Promise<{ saved: boolean; bookmarks: string[] }> {
  const resp = await authorizedFetch('/api/library/bookmarks/toggle', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemKey }),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to update bookmark.');
  return data;
}

export async function createCustomLibraryEntry(input: {
  type: string;
  text: string;
  source: string;
  target: string;
  tone?: string;
  meaning: string;
  domain?: string;
}): Promise<CustomLibraryEntry> {
  const resp = await authorizedFetch('/api/library/custom', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to save custom library item.');
  return data.item;
}

export async function deleteCustomLibraryEntry(id: string): Promise<void> {
  const resp = await authorizedFetch(`/api/library/custom/${encodeURIComponent(id)}`, { method: 'DELETE' });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to remove custom library item.');
}

// --- Integrations Hub ---
export interface IntegrationsOverviewResponse {
  isDemo: boolean;
  apiBaseUrl: string;
  apiKeys: IntegrationApiKey[];
  webhooks: IntegrationWebhook[];
  connectors: IntegrationConnector[];
  deliveryLogs: IntegrationDeliveryLog[];
  meetingBaas: {
    configured: boolean;
    webhookEndpoint: string;
    callbackEndpoint: string;
    streamWsEndpoint: string;
    activeBotsCount: number;
  };
}

export async function fetchIntegrationsOverview(): Promise<IntegrationsOverviewResponse> {
  const resp = await authorizedFetch('/api/integrations/overview');
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to load integrations.');
  return data;
}

export async function createIntegrationApiKey(
  name: string,
  scopes: string[]
): Promise<{ record: IntegrationApiKey; rawKey: string }> {
  const resp = await authorizedFetch('/api/integrations/api-keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, scopes }),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to create API key.');
  return data;
}

export async function revokeIntegrationApiKey(id: string): Promise<void> {
  const resp = await authorizedFetch(`/api/integrations/api-keys/${encodeURIComponent(id)}`, { method: 'DELETE' });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to revoke API key.');
}

export async function createIntegrationWebhook(input: {
  name: string;
  url: string;
  events: string[];
}): Promise<{ webhook: IntegrationWebhook; signingSecret: string }> {
  const resp = await authorizedFetch('/api/integrations/webhooks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to create webhook.');
  return data;
}

export async function toggleIntegrationWebhook(id: string, enabled: boolean): Promise<void> {
  const resp = await authorizedFetch(`/api/integrations/webhooks/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to toggle webhook.');
}

export async function deleteIntegrationWebhook(id: string): Promise<void> {
  const resp = await authorizedFetch(`/api/integrations/webhooks/${encodeURIComponent(id)}`, { method: 'DELETE' });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to delete webhook.');
}

export async function testIntegrationWebhook(id: string): Promise<{
  ok: boolean;
  statusCode: number | null;
  latencyMs: number;
  summary: string;
  log: IntegrationDeliveryLog;
}> {
  const resp = await authorizedFetch(`/api/integrations/webhooks/${encodeURIComponent(id)}/test`, {
    method: 'POST',
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Webhook test failed.');
  return data;
}

export async function saveIntegrationConnector(
  provider: string,
  input: {
    enabled: boolean;
    workspaceLabel?: string;
    webhookUrl?: string;
    defaultTargetLang?: string;
    syncMode?: string;
  }
): Promise<IntegrationConnector> {
  const resp = await authorizedFetch(`/api/integrations/connectors/${encodeURIComponent(provider)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to save connector.');
  return data.connector;
}

export async function testIntegrationConnector(provider: string): Promise<{
  ok: boolean;
  statusCode?: number | null;
  latencyMs?: number;
  summary: string;
  log: IntegrationDeliveryLog;
}> {
  const resp = await authorizedFetch(`/api/integrations/connectors/${encodeURIComponent(provider)}/test`, {
    method: 'POST',
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Connector test failed.');
  return data;
}

// --- Contracts (54 African Jurisdictions) Client ---
export async function fetchContracts(params?: {
  box?: 'all' | 'sent' | 'received' | 'drafts' | 'signed';
  q?: string;
  jurisdiction?: string;
}): Promise<ContractRecord[]> {
  const sp = new URLSearchParams();
  if (params?.box) sp.set('box', params.box);
  if (params?.q) sp.set('q', params.q);
  if (params?.jurisdiction) sp.set('jurisdiction', params.jurisdiction);
  const qs = sp.toString();
  const resp = await authorizedFetch(`/api/contracts${qs ? `?${qs}` : ''}`);
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to load contracts.');
  return data.contracts || [];
}

export async function fetchContractDetail(id: string): Promise<{
  contract: ContractRecord;
  events: ContractInteractionEvent[];
}> {
  const resp = await authorizedFetch(`/api/contracts/${encodeURIComponent(id)}`);
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to load contract details.');
  return data;
}

export async function createContractRecord(input: {
  title: string;
  contractType: string;
  jurisdictionCode: string;
  governingLaw?: string;
  language?: string;
  currency?: string;
  contractValue?: string;
  counterpartyName?: string;
  counterpartyEmail?: string;
  summary?: string;
  clauses?: ContractClause[];
  bodyMarkdown?: string;
}): Promise<ContractRecord> {
  const resp = await authorizedFetch('/api/contracts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to save contract.');
  return data.contract;
}

export async function generateAiContract(input: {
  jurisdictionCode: string;
  contractType: string;
  partyAName?: string;
  counterpartyName?: string;
  counterpartyEmail?: string;
  language?: string;
  currency?: string;
  contractValue?: string;
  clauseCount?: number;
  scopeNotes?: string;
}): Promise<ContractRecord> {
  const resp = await authorizedFetch('/api/contracts/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to generate contract.');
  return data.contract;
}

export async function updateContractRecord(
  id: string,
  patch: Partial<{
    title: string;
    contractType: string;
    jurisdictionCode: string;
    jurisdictionName: string;
    governingLaw: string;
    language: string;
    currency: string;
    contractValue: string;
    counterpartyName: string;
    counterpartyEmail: string;
    summary: string;
    clauses: ContractClause[];
    bodyMarkdown: string;
    localizedTitle: string | null;
    localizedBody: string | null;
    shareEnabled: boolean;
  }>
): Promise<ContractRecord> {
  const resp = await authorizedFetch(`/api/contracts/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to save contract edits.');
  return data.contract;
}

export async function deleteContractRecord(id: string): Promise<void> {
  const resp = await authorizedFetch(`/api/contracts/${encodeURIComponent(id)}`, { method: 'DELETE' });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to delete contract.');
}

export async function localizeContract(
  id: string,
  input: { targetLanguage: string; targetRegion?: string; legalRegister?: string }
): Promise<{
  contract: ContractRecord;
  legalAlignmentNote: string;
  backTranslationCheck: string;
}> {
  const resp = await authorizedFetch(`/api/contracts/${encodeURIComponent(id)}/localize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to localize contract.');
  return data;
}

export async function generateContractLink(
  id: string,
  options?: { rotate?: boolean; enabled?: boolean }
): Promise<{ contract: ContractRecord; shareUrl: string | null }> {
  const resp = await authorizedFetch(`/api/contracts/${encodeURIComponent(id)}/link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options || {}),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to update signing link.');
  return data;
}

export async function sendContractToRecipient(
  id: string,
  input: { recipientName: string; recipientEmail: string }
): Promise<{ contract: ContractRecord; shareUrl: string | null; inboundDelivered: boolean }> {
  const resp = await authorizedFetch(`/api/contracts/${encodeURIComponent(id)}/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to send contract.');
  return data;
}

export async function receiveInboundContract(input: {
  tokenOrUrl?: string;
  createSample?: boolean;
  jurisdictionCode?: string;
}): Promise<ContractRecord> {
  const resp = await authorizedFetch('/api/contracts/receive-inbound', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to receive contract.');
  return data.contract;
}

export async function fetchContractsAnalytics(): Promise<ContractAnalyticsResponse> {
  const resp = await authorizedFetch('/api/contracts/analytics/summary');
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to load contract analytics.');
  return data;
}

export async function fetchPublicContract(token: string): Promise<ContractRecord> {
  const resp = await fetch(`/api/contracts/public/${encodeURIComponent(token)}`);
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Contract link is invalid or unavailable.');
  return data.contract;
}

export async function trackPublicContract(
  token: string,
  payload: { eventType: 'link_clicked' | 'viewed' | 'scroll_milestone'; durationSeconds?: number; scrollPct?: number }
): Promise<void> {
  await fetch(`/api/contracts/public/${encodeURIComponent(token)}/track`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => {});
}

export async function requestPublicContractOtp(
  token: string,
  signerEmail: string
): Promise<{ ok: boolean; maskedEmail: string; expiresInSeconds: number }> {
  const resp = await fetch(`/api/contracts/public/${encodeURIComponent(token)}/request-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ signerEmail }),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to send verification code.');
  return data;
}

export async function signPublicContract(
  token: string,
  payload: {
    signerName: string;
    signerTitle?: string;
    signerEmail: string;
    otpCode: string;
    signatureData: string;
  }
): Promise<ContractRecord> {
  const resp = await fetch(`/api/contracts/public/${encodeURIComponent(token)}/sign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to execute digital signature.');
  return data.contract;
}

export async function declinePublicContract(
  token: string,
  payload: { signerName?: string; reason?: string }
): Promise<ContractRecord> {
  const resp = await fetch(`/api/contracts/public/${encodeURIComponent(token)}/decline`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to decline contract.');
  return data.contract;
}

// --- Localization Studio Verifiable Authenticity Certificate Lookup --- //

export async function verifyPublicEvalReport(token: string): Promise<{
  report: EvalVerifiableReport;
  run: EvalRunRecord | null;
  verification: {
    integrityVerified: boolean;
    hashMatches: boolean;
    signatureMatches: boolean;
    algorithm: string;
    recomputedHash: string;
    verifiedAt: string;
  };
}> {
  const resp = await fetch(`/api/evaluations/verify/${encodeURIComponent(token)}`);
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Verification token invalid or disabled.');
  return data;
}

// --- 7-Stage Traceable Research Pipeline --- //
import type { ResearchPipelineRun } from '../types';

export async function fetchResearchPipelineRuns(): Promise<ResearchPipelineRun[]> {
  const resp = await authorizedFetch('/api/research-pipeline/runs');
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to load research pipeline runs.');
  return data.runs || [];
}

export async function deleteResearchPipelineRunRecord(id: string): Promise<void> {
  const resp = await authorizedFetch(`/api/research-pipeline/runs/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok) throw new Error(data?.error || 'Failed to delete research pipeline run.');
}

export async function streamResearchPipeline(
  input: {
    question: string;
    region: string;
    disciplinaryLens: string;
    seedUrls: string[];
  },
  callbacks: {
    onRunUpdate: (run: ResearchPipelineRun) => void;
    onComplete: (run: ResearchPipelineRun) => void;
    onError: (message: string, partialRun?: ResearchPipelineRun) => void;
  },
  signal?: AbortSignal
): Promise<void> {
  const resp = await authorizedFetch('/api/research-pipeline/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  });

  if (!resp.ok) {
    const errData = await safeParseJson<any>(resp);
    throw new Error(errData?.error || `Research pipeline failed (${resp.status}).`);
  }

  if (!resp.body) {
    throw new Error('Streaming response body is unavailable.');
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const dispatchBlock = (block: string) => {
    const lines = block.split(/\r?\n/);
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    try {
      const payload = JSON.parse(rawData);
      if (eventName === 'run_update' && payload.run) {
        callbacks.onRunUpdate(payload.run);
      } else if (eventName === 'complete' && payload.run) {
        notifyWalletChanged();
        callbacks.onComplete(payload.run);
      } else if (eventName === 'error') {
        callbacks.onError(payload.error || 'Research pipeline stage failed.', payload.run);
      }
    } catch {
      // ignore malformed SSE chunk
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sepIdx = buffer.indexOf('\n\n');
    while (sepIdx !== -1) {
      const block = buffer.slice(0, sepIdx);
      buffer = buffer.slice(sepIdx + 2);
      if (block.trim()) dispatchBlock(block);
      sepIdx = buffer.indexOf('\n\n');
    }
  }
  if (buffer.trim()) {
    dispatchBlock(buffer);
  }
}

export function safeHttpUrl(rawUrl?: string | null, allowRelative = false): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  if (allowRelative && trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

async function getPublicRequestVerification(): Promise<{
  headers: Record<string, string>;
  powBody: Record<string, string>;
}> {
  const authHeaders = await getAuthHeaders();
  if (authHeaders.Authorization) {
    return { headers: authHeaders, powBody: {} };
  }
  const chResp = await fetch('/api/public/challenge', { cache: 'no-store' });
  const chData = await safeParseJson<any>(chResp);
  if (!chResp.ok || !chData?.challengeToken || !chData?.nonce || !chData?.difficulty) {
    throw new Error(chData?.error || 'Unable to obtain security verification challenge.');
  }
  const powNonce = solvePowChallenge(String(chData.nonce), Number(chData.difficulty));
  return {
    headers: {},
    powBody: {
      powChallenge: String(chData.challengeToken),
      powNonce,
    },
  };
}

export async function submitContactInquiry(payload: {
  name: string;
  company?: string;
  email: string;
  message: string;
}): Promise<{ ok: boolean; inquiryId: string; createdAt: string }> {
  const { headers, powBody } = await getPublicRequestVerification();
  const resp = await fetch('/api/contact', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ ...payload, ...powBody }),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok || data?._convertedFromHtml) {
    throw new Error(data?.error || 'Failed to submit inquiry.');
  }
  return data;
}

export async function runPublicShowcaseTranslate(payload: {
  text: string;
  targetLang: string;
  tone?: string;
  targetRegion?: string;
}): Promise<any> {
  const { headers, powBody } = await getPublicRequestVerification();
  const resp = await fetch('/api/public/showcase-translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ ...payload, ...powBody }),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok || data?._convertedFromHtml) {
    throw new Error(data?.error || 'Preview localization failed.');
  }
  return data;
}

export async function extractStudioDocumentText(
  fileName: string,
  mimeType: string,
  base64Data: string
): Promise<{ text: string; format: string; fileName: string; charCount: number }> {
  const resp = await authorizedFetch('/api/studio/extract-document', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName, mimeType, base64Data }),
  });
  const data = await safeParseJson<any>(resp);
  if (!resp.ok || data?._convertedFromHtml) {
    throw new Error(data?.error || 'Failed to extract text from document.');
  }
  return data;
}
