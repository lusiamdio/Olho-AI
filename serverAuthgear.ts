import crypto from 'node:crypto';

export const DEFAULT_AUTHGEAR_ADMIN_ENDPOINT = 'https://olho-ai.authgear.cloud/_api/admin/graphql';

export interface AuthgearConfig {
  endpoint: string;
  projectId: string;
  keyId: string;
  privateKeyPem: string;
  configured: boolean;
  missing: string[];
}

function normalizePem(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  return trimmed.replace(/\\n/g, '\n');
}

function inferProjectIdFromEndpoint(endpoint: string): string {
  try {
    const u = new URL(endpoint);
    const m = u.hostname.match(/^([a-z0-9-]+)\.authgear\.cloud$/i);
    if (m?.[1]) return m[1];
  } catch {
    // ignore
  }
  return '';
}

export function validateAuthgearEndpoint(rawEndpoint: string): string {
  const candidate = String(rawEndpoint || DEFAULT_AUTHGEAR_ADMIN_ENDPOINT).trim() || DEFAULT_AUTHGEAR_ADMIN_ENDPOINT;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw Object.assign(new Error('Invalid AUTHGEAR_ADMIN_ENDPOINT URL.'), { status: 500 });
  }
  if (parsed.protocol !== 'https:') {
    throw Object.assign(new Error('AUTHGEAR_ADMIN_ENDPOINT must use HTTPS.'), { status: 500 });
  }
  if (!parsed.pathname.endsWith('/_api/admin/graphql')) {
    throw Object.assign(new Error('AUTHGEAR_ADMIN_ENDPOINT must target /_api/admin/graphql.'), { status: 500 });
  }
  return parsed.toString();
}

export function getAuthgearConfig(): AuthgearConfig {
  const endpoint = validateAuthgearEndpoint(
    process.env.AUTHGEAR_ADMIN_ENDPOINT || process.env.AUTHGEAR_ENDPOINT || DEFAULT_AUTHGEAR_ADMIN_ENDPOINT
  );
  const keyId = String(process.env.AUTHGEAR_KEY_ID || process.env.AUTHGEAR_ADMIN_KEY_ID || '').trim();
  const privateKeyPem = normalizePem(
    process.env.AUTHGEAR_PRIVATE_KEY || process.env.AUTHGEAR_ADMIN_PRIVATE_KEY || ''
  );
  const projectId =
    String(process.env.AUTHGEAR_PROJECT_ID || '').trim() || inferProjectIdFromEndpoint(endpoint);

  const missing: string[] = [];
  if (!projectId) missing.push('AUTHGEAR_PROJECT_ID');
  if (!keyId) missing.push('AUTHGEAR_KEY_ID');
  if (!privateKeyPem) missing.push('AUTHGEAR_PRIVATE_KEY');

  return {
    endpoint,
    projectId,
    keyId,
    privateKeyPem,
    configured: missing.length === 0,
    missing,
  };
}

function toBase64Url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

export function createAuthgearAdminJwt(cfg: Pick<AuthgearConfig, 'projectId' | 'keyId' | 'privateKeyPem'>, nowSec = Math.floor(Date.now() / 1000)): string {
  if (!cfg.projectId || !cfg.keyId || !cfg.privateKeyPem) {
    throw Object.assign(new Error('Authgear Admin API credentials are not configured.'), { status: 503 });
  }

  let keyObject: crypto.KeyObject;
  try {
    keyObject = crypto.createPrivateKey(cfg.privateKeyPem);
  } catch {
    throw Object.assign(new Error('AUTHGEAR_PRIVATE_KEY is not a valid PEM private key.'), { status: 500 });
  }

  const headerSegment = toBase64Url(
    JSON.stringify({
      alg: 'RS256',
      typ: 'JWT',
      kid: cfg.keyId,
    })
  );
  const payloadSegment = toBase64Url(
    JSON.stringify({
      aud: cfg.projectId,
      iat: nowSec - 30,
      exp: nowSec + 300,
    })
  );
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(keyObject);

  return `${signingInput}.${toBase64Url(signature)}`;
}

export async function executeAuthgearAdminGraphql(params: {
  query: string;
  variables?: Record<string, unknown>;
  operationName?: string;
}): Promise<{ status: number; data: any }> {
  const cfg = getAuthgearConfig();
  if (!cfg.configured) {
    throw Object.assign(
      new Error(`Authgear Admin API is not configured on the server (missing: ${cfg.missing.join(', ')}).`),
      { status: 503 }
    );
  }

  const query = String(params.query || '').trim();
  if (!query || query.length > 32_000) {
    throw Object.assign(new Error('A valid GraphQL query string (1-32000 chars) is required.'), { status: 400 });
  }

  const token = createAuthgearAdminJwt(cfg);
  const bodyPayload: Record<string, unknown> = { query };
  if (params.variables && typeof params.variables === 'object' && !Array.isArray(params.variables)) {
    bodyPayload.variables = params.variables;
  }
  if (typeof params.operationName === 'string' && params.operationName.trim()) {
    bodyPayload.operationName = params.operationName.trim().slice(0, 128);
  }

  const resp = await fetch(cfg.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(bodyPayload),
    signal: AbortSignal.timeout(15_000),
  });

  const rawText = await resp.text();
  let parsed: any = null;
  try {
    parsed = rawText ? JSON.parse(rawText) : null;
  } catch {
    parsed = { raw: rawText.slice(0, 1000) };
  }

  if (!resp.ok) {
    const errMsg =
      (parsed && (parsed.error_description || parsed.error?.message || parsed.message)) ||
      `Authgear Admin API returned HTTP ${resp.status}.`;
    throw Object.assign(new Error(String(errMsg)), { status: resp.status === 401 || resp.status === 403 ? resp.status : 502 });
  }

  return { status: resp.status, data: parsed };
}
