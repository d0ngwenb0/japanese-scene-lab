/**
 * Vertex AI & Cloud Text-to-Speech transport helper for local Node scripts.
 *
 * Priority (unless USE_AI_STUDIO=1):
 *   1. Keyless Cloud Run Proxy: VERTEX_PROXY_URL + VERTEX_PROXY_PASSCODE
 *   2. Direct Service Account JSON: GOOGLE_APPLICATION_CREDENTIALS (or ./.gcp-sa.json)
 *
 * Reads process.env dynamically at call time so callers loading .env.local after
 * module imports work seamlessly.
 */
import crypto from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

let tokenCache = { key: '', token: '', expiresAt: 0 };

function envTrim(name, fallback = '') {
  const value = process.env[name];
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function resolveSaPath() {
  const raw = envTrim('GOOGLE_APPLICATION_CREDENTIALS');
  const candidate = raw
    ? (isAbsolute(raw) ? raw : resolve(ROOT_DIR, raw))
    : join(ROOT_DIR, '.gcp-sa.json');
  if (!existsSync(candidate)) return null;
  try {
    const parsed = JSON.parse(readFileSync(candidate, 'utf8'));
    if (parsed?.client_email && parsed?.private_key) {
      return { path: candidate, data: parsed };
    }
  } catch {
    // ignore malformed SA file
  }
  return null;
}

/**
 * Returns active Vertex AI / Cloud TTS configuration from environment variables.
 * @returns {{
 *   mode: 'proxy' | 'sa' | 'none',
 *   proxyUrl: string,
 *   proxyPasscode: string,
 *   projectId: string,
 *   location: string,
 *   ttsModel: string,
 *   clientEmail: string,
 *   saPath: string,
 * }}
 */
export function getVertexConfig() {
  const location = envTrim('GCP_LOCATION', 'global');
  const ttsModel = envTrim('GCP_TTS_MODEL', 'gemini-2.5-flash-tts');

  if (envTrim('USE_AI_STUDIO') === '1') {
    return {
      mode: 'none',
      proxyUrl: '',
      proxyPasscode: '',
      projectId: '',
      location,
      ttsModel,
      clientEmail: '',
      saPath: '',
    };
  }

  const proxyUrl = envTrim('VERTEX_PROXY_URL').replace(/\/+$/, '');
  const proxyPasscode = envTrim('VERTEX_PROXY_PASSCODE');
  if (proxyUrl && proxyPasscode) {
    return {
      mode: 'proxy',
      proxyUrl,
      proxyPasscode,
      projectId: envTrim('GCP_PROJECT_ID', 'gen-lang-client-0449214252'),
      location,
      ttsModel,
      clientEmail: '',
      saPath: '',
    };
  }

  const sa = resolveSaPath();
  if (sa) {
    return {
      mode: 'sa',
      proxyUrl: '',
      proxyPasscode: '',
      projectId: envTrim('GCP_PROJECT_ID') || String(sa.data.project_id || '').trim(),
      location,
      ttsModel,
      clientEmail: String(sa.data.client_email).trim(),
      saPath: sa.path,
    };
  }

  return {
    mode: 'none',
    proxyUrl: '',
    proxyPasscode: '',
    projectId: '',
    location,
    ttsModel,
    clientEmail: '',
    saPath: '',
  };
}

/** Returns true when Vertex AI / Cloud TTS routing is configured and enabled. */
export function isVertexConfigured() {
  return getVertexConfig().mode !== 'none';
}

function base64Url(input) {
  return Buffer.from(input).toString('base64url');
}

/** Exchanges a Service Account key for a short-lived Google Cloud OAuth2 access token. */
export async function getAccessToken(scopes = ['https://www.googleapis.com/auth/cloud-platform']) {
  const sa = resolveSaPath();
  if (!sa) {
    throw new Error('Service Account JSON not found for direct GCP token exchange');
  }
  const cacheKey = `${sa.path}|${scopes.join(' ')}`;
  if (tokenCache.token && tokenCache.key === cacheKey && Date.now() < tokenCache.expiresAt - 120_000) {
    return tokenCache.token;
  }

  const { client_email: clientEmail, private_key: privateKey, token_uri: tokenUri } = sa.data;
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: clientEmail,
      scope: scopes.join(' '),
      aud: tokenUri || 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = signer.sign(privateKey, 'base64url');

  const res = await fetch(tokenUri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`OAuth token exchange failed (${res.status}): ${detail.slice(0, 300)}`);
  }
  const payload = await res.json();
  tokenCache = {
    key: cacheKey,
    token: payload.access_token,
    expiresAt: Date.now() + Number(payload.expires_in || 3600) * 1000,
  };
  return tokenCache.token;
}

/** Builds a Vertex AI publisher model REST endpoint URL. */
export function vertexModelUrl(model, method = 'generateContent', overrides = {}) {
  const cfg = getVertexConfig();
  const projectId = overrides.projectId || cfg.projectId;
  const location = overrides.location || cfg.location || 'global';
  if (!projectId) {
    throw new Error('GCP_PROJECT_ID is required for direct Vertex AI calls');
  }
  const host = location === 'global' ? 'aiplatform.googleapis.com' : `${location}-aiplatform.googleapis.com`;
  const base = `https://${host}/v1/projects/${encodeURIComponent(projectId)}/locations/${encodeURIComponent(location)}/publishers/google/models/${encodeURIComponent(model)}:${method}`;
  return method === 'streamGenerateContent' ? `${base}?alt=sse` : base;
}

/** Sends a `:generateContent` request through Vertex AI (proxy or direct SA). */
export async function vertexGenerateContent({ model, body, location, signal }) {
  const cfg = getVertexConfig();
  if (cfg.mode === 'proxy') {
    return fetch(`${cfg.proxyUrl}/v1/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-proxy-passcode': cfg.proxyPasscode,
      },
      body: JSON.stringify(body),
      signal,
    });
  }
  if (cfg.mode === 'sa') {
    const token = await getAccessToken();
    return fetch(vertexModelUrl(model, 'generateContent', { location }), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal,
    });
  }
  throw new Error('Vertex AI is not configured (set VERTEX_PROXY_URL + VERTEX_PROXY_PASSCODE or GOOGLE_APPLICATION_CREDENTIALS)');
}

/** Synthesizes audio via Google Cloud Text-to-Speech (proxy or direct SA) and returns raw decoded Buffer. */
export async function cloudTtsSynthesize({ input, voice, audioConfig, signal }) {
  const cfg = getVertexConfig();
  const payload = { input, voice, audioConfig };
  let res;

  if (cfg.mode === 'proxy') {
    res = await fetch(`${cfg.proxyUrl}/v1/tts:synthesize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-proxy-passcode': cfg.proxyPasscode,
      },
      body: JSON.stringify(payload),
      signal,
    });
  } else if (cfg.mode === 'sa') {
    const token = await getAccessToken();
    if (!cfg.projectId) {
      throw new Error('GCP_PROJECT_ID is required for Cloud Text-to-Speech');
    }
    res = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'x-goog-user-project': cfg.projectId,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal,
    });
  } else {
    throw new Error('Vertex AI / Cloud TTS is not configured');
  }

  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 500);
    throw new Error(`Cloud TTS ${res.status}: ${detail}`);
  }
  const json = await res.json();
  if (!json?.audioContent) {
    throw new Error('Cloud TTS 返回里没有 audioContent 数据');
  }
  return Buffer.from(json.audioContent, 'base64');
}
