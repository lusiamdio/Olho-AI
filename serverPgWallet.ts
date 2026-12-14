import crypto from 'crypto';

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

export interface AdminUserSummary {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'user';
  plan: string;
}

export function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return { url, anonKey, serviceRoleKey };
}

function getAuthCredentials(userJwt?: string | null, requireServiceRole = false): { apikey: string; bearer: string } {
  const cfg = getSupabaseConfig();
  if (!cfg.url) {
    throw Object.assign(new Error('SUPABASE_URL is not configured on the server.'), { status: 503 });
  }
  if (cfg.serviceRoleKey) {
    return { apikey: cfg.serviceRoleKey, bearer: cfg.serviceRoleKey };
  }
  if (requireServiceRole) {
    throw Object.assign(
      new Error('SUPABASE_SERVICE_ROLE_KEY is required on the server for this operation.'),
      { status: 503 }
    );
  }
  if (userJwt && cfg.anonKey) {
    return { apikey: cfg.anonKey, bearer: userJwt };
  }
  throw Object.assign(
    new Error('SUPABASE_SERVICE_ROLE_KEY or a signed-in user session is required to access Postgres wallet balances.'),
    { status: 503 }
  );
}

async function callSupabaseRpc<T>(
  fnName: string,
  payload: Record<string, any>,
  options: { userJwt?: string | null; requireServiceRole?: boolean } = {}
): Promise<T> {
  const { url } = getSupabaseConfig();
  if (!url) {
    throw Object.assign(new Error('SUPABASE_URL is not configured on the server.'), { status: 503 });
  }
  const creds = getAuthCredentials(options.userJwt, options.requireServiceRole);

  const resp = await fetch(`${url}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: creds.apikey,
      Authorization: `Bearer ${creds.bearer}`,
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
    const err = Object.assign(new Error(msg), { status: resp.status >= 400 && resp.status < 500 ? resp.status : 502 });
    throw err;
  }

  return parsed as T;
}

export async function getOrCreateWalletPg(
  userId: string,
  email?: string | null,
  userJwt?: string | null
): Promise<WalletSnapshot> {
  return callSupabaseRpc<WalletSnapshot>(
    'olho_get_or_create_wallet',
    {
      p_user_id: String(userId).trim(),
      p_email: email ? String(email).trim() : null,
    },
    { userJwt }
  );
}

export async function consumeTokensPg(params: {
  userId: string;
  email?: string | null;
  cost: number;
  externalRef: string;
  description: string;
  userJwt?: string | null;
}): Promise<
  | { ok: true; wallet: WalletSnapshot; tokensCharged: number; alreadyProcessed: boolean }
  | { ok: false; wallet: WalletSnapshot; tokensRequired: number }
> {
  const cleanRef = String(params.externalRef || '').trim() || `usage:${crypto.randomUUID()}`;
  const safeCost = Math.max(1, Math.floor(Number(params.cost) || 1));
  const data = await callSupabaseRpc<any>(
    'olho_consume_tokens',
    {
      p_user_id: String(params.userId).trim(),
      p_email: params.email ? String(params.email).trim() : null,
      p_cost: safeCost,
      p_external_ref: cleanRef,
      p_description: String(params.description || 'AI usage').slice(0, 240),
    },
    { userJwt: params.userJwt }
  );

  if (data?.ok) {
    return {
      ok: true,
      wallet: data.wallet as WalletSnapshot,
      tokensCharged: Number(data.tokensCharged ?? safeCost),
      alreadyProcessed: Boolean(data.alreadyProcessed),
    };
  }

  return {
    ok: false,
    wallet: data.wallet as WalletSnapshot,
    tokensRequired: Number(data?.tokensRequired ?? safeCost),
  };
}

export async function creditPurchasedTokensPg(params: {
  userId: string;
  email?: string | null;
  tokens: number;
  amountUsdCents: number;
  provider: 'stripe' | 'paypal' | 'eft' | 'manual';
  externalRef: string;
  description: string;
}): Promise<{ wallet: WalletSnapshot; alreadyProcessed: boolean }> {
  const cleanRef = String(params.externalRef || '').trim();
  if (!cleanRef) {
    throw Object.assign(new Error('Unique payment external reference is required.'), { status: 400 });
  }
  const data = await callSupabaseRpc<any>(
    'olho_credit_purchased_tokens',
    {
      p_user_id: String(params.userId).trim(),
      p_email: params.email ? String(params.email).trim() : null,
      p_tokens: Math.max(1, Math.floor(Number(params.tokens) || 0)),
      p_amount_usd_cents: Math.max(0, Math.floor(Number(params.amountUsdCents) || 0)),
      p_provider: params.provider,
      p_external_ref: cleanRef,
      p_description: String(params.description || 'Token top-up').slice(0, 240),
    },
    { requireServiceRole: true }
  );

  return {
    alreadyProcessed: Boolean(data?.alreadyProcessed),
    wallet: data.wallet as WalletSnapshot,
  };
}

export async function getTokenTransactionsPg(
  userId: string,
  limit = 50,
  userJwt?: string | null
): Promise<TokenTransactionRecord[]> {
  const safeLimit = Math.min(100, Math.max(1, Math.floor(Number(limit) || 50)));
  const rows = await callSupabaseRpc<TokenTransactionRecord[]>(
    'olho_list_token_transactions',
    {
      p_user_id: String(userId).trim(),
      p_limit: safeLimit,
    },
    { userJwt }
  );
  return Array.isArray(rows) ? rows : [];
}

export async function findSupabaseUserIdByEmail(email: string): Promise<string | null> {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return null;
  const { url, serviceRoleKey } = getSupabaseConfig();
  if (!serviceRoleKey) return null;

  try {
    const resp = await fetch(
      `${url}/rest/v1/profiles?email=ilike.${encodeURIComponent(cleanEmail)}&select=id&limit=1`,
      {
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
      }
    );
    if (!resp.ok) return null;
    const rows: any = await resp.json().catch(() => []);
    return Array.isArray(rows) && rows[0]?.id ? String(rows[0].id) : null;
  } catch {
    return null;
  }
}

export async function adminListSupabaseUsers(): Promise<AdminUserSummary[]> {
  const { url } = getSupabaseConfig();
  const creds = getAuthCredentials(null, true);
  const resp = await fetch(
    `${url}/rest/v1/profiles?select=id,name,email,role,plan&order=name.asc`,
    {
      headers: {
        apikey: creds.apikey,
        Authorization: `Bearer ${creds.bearer}`,
      },
    }
  );
  const rows: any = await resp.json().catch(() => []);
  if (!resp.ok) {
    throw Object.assign(new Error(rows?.message || `Unable to list workspace users (${resp.status}).`), {
      status: resp.status || 502,
    });
  }
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name || ''),
    email: String(r.email || ''),
    role: r.role === 'admin' ? 'admin' : 'user',
    plan: String(r.plan || 'Free'),
  }));
}

export async function adminUpdateSupabaseUserRole(
  userId: string,
  role: 'admin' | 'user'
): Promise<AdminUserSummary[]> {
  const { url } = getSupabaseConfig();
  const creds = getAuthCredentials(null, true);
  const resp = await fetch(
    `${url}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`,
    {
      method: 'PATCH',
      headers: {
        apikey: creds.apikey,
        Authorization: `Bearer ${creds.bearer}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ role }),
    }
  );
  if (!resp.ok) {
    const errBody: any = await resp.json().catch(() => ({}));
    throw Object.assign(new Error(errBody?.message || `Unable to update user role (${resp.status}).`), {
      status: resp.status || 502,
    });
  }
  return adminListSupabaseUsers();
}

export async function listRecentPostgresBillingActivity(limit = 30): Promise<
  Array<{
    id: string;
    category: 'billing';
    actor: string;
    action: string;
    timestamp: string;
  }>
> {
  const { url, serviceRoleKey } = getSupabaseConfig();
  if (!serviceRoleKey) return [];
  const safeLimit = Math.max(1, Math.min(100, Math.floor(Number(limit) || 30)));
  try {
    const resp = await fetch(
      `${url}/rest/v1/token_transactions?select=id,user_id,kind,description,created_at&order=created_at.desc&limit=${safeLimit}`,
      {
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
      }
    );
    if (!resp.ok) return [];
    const rows: any = await resp.json().catch(() => []);
    if (!Array.isArray(rows) || rows.length === 0) return [];

    const uniqueUserIds = Array.from(new Set(rows.map((r: any) => String(r.user_id)).filter(Boolean)));
    const emailMap = new Map<string, string>();
    if (uniqueUserIds.length > 0) {
      const safeUuids = uniqueUserIds.filter((id) => /^[0-9a-f-]{36}$/i.test(id));
      if (safeUuids.length > 0) {
        const pResp = await fetch(
          `${url}/rest/v1/profiles?id=in.(${safeUuids.join(',')})&select=id,email`,
          {
            headers: {
              apikey: serviceRoleKey,
              Authorization: `Bearer ${serviceRoleKey}`,
            },
          }
        );
        if (pResp.ok) {
          const pRows: any = await pResp.json().catch(() => []);
          if (Array.isArray(pRows)) {
            for (const p of pRows) {
              if (p?.id && p?.email) emailMap.set(String(p.id), String(p.email));
            }
          }
        }
      }
    }

    return rows.map((r: any) => ({
      id: `tx-${r.id}`,
      category: 'billing' as const,
      actor: emailMap.get(String(r.user_id)) || 'Workspace User',
      action: String(r.description || r.kind || 'Token transaction'),
      timestamp: String(r.created_at),
    }));
  } catch {
    return [];
  }
}
