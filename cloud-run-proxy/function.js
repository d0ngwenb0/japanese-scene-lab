'use strict';

const functions = require('@google-cloud/functions-framework');
const crypto = require('node:crypto');
const fs = require('node:fs');

const DEFAULT_ORIGINS =
  'https://d0ngwenb0.github.io;http://localhost:5173;http://127.0.0.1:5173';
const METADATA_BASE = 'http://metadata.google.internal/computeMetadata/v1';
const MODEL_NAME_RE = /^[a-z0-9][a-z0-9._-]{1,80}$/i;

const DEFAULT_MODELS = [
  { id: 'gemini-4-argon', label: 'Gemini 4 Argon（高阶推理・推荐）' },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen（均衡快）' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash（极速稳定）' },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon（深度推理・较慢）' },
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
];

function getEnv(name, fallback = '') {
  return (process.env[name] || fallback).trim();
}

function parseAllowedOrigins(raw) {
  return new Set(
    (raw || DEFAULT_ORIGINS)
      .split(/[,;\s]+/)
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean),
  );
}

function parseVertexModels(raw) {
  if (!raw) return DEFAULT_MODELS;
  if (raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length) {
        return parsed
          .map((item) => {
            if (typeof item === 'string') return { id: item, label: item };
            if (item && typeof item.id === 'string') {
              return { id: item.id, label: String(item.label || item.id) };
            }
            return null;
          })
          .filter(Boolean);
      }
    } catch {
      // fall back to delimiter parsing
    }
  }
  const list = raw
    .split(/[,;\s]+/)
    .map((id) => id.trim())
    .filter(Boolean)
    .map((id) => ({ id, label: id }));
  return list.length ? list : DEFAULT_MODELS;
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest();
}

function isValidPasscode(provided, expected) {
  if (!expected || typeof provided !== 'string' || !provided) return false;
  return crypto.timingSafeEqual(sha256(provided), sha256(expected));
}

let cachedProjectId = '';
let tokenCache = { token: '', expiresAt: 0 };

function base64Url(input) {
  return Buffer.from(input).toString('base64url');
}

async function getProjectId() {
  if (cachedProjectId) return cachedProjectId;
  const fromEnv = getEnv('GCP_PROJECT_ID');
  if (fromEnv) {
    cachedProjectId = fromEnv;
    return cachedProjectId;
  }

  const saPath = getEnv('GOOGLE_APPLICATION_CREDENTIALS');
  if (saPath && fs.existsSync(saPath)) {
    const sa = JSON.parse(fs.readFileSync(saPath, 'utf8'));
    if (sa.project_id) {
      cachedProjectId = String(sa.project_id).trim();
      return cachedProjectId;
    }
  }

  const res = await fetch(`${METADATA_BASE}/project/project-id`, {
    headers: { 'Metadata-Flavor': 'Google' },
  });
  if (res.ok) {
    const id = (await res.text()).trim();
    if (id) {
      cachedProjectId = id;
      return cachedProjectId;
    }
  }

  cachedProjectId = 'gen-lang-client-0449214252';
  return cachedProjectId;
}

async function fetchSaToken(saPath) {
  const sa = JSON.parse(fs.readFileSync(saPath, 'utf8'));
  if (!sa.client_email || !sa.private_key) {
    throw new Error('Invalid service account JSON');
  }
  if (!cachedProjectId && sa.project_id) {
    cachedProjectId = String(sa.project_id).trim();
  }
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/cloud-platform',
      aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = signer.sign(sa.private_key, 'base64url');

  const res = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`SA OAuth token error (${res.status}): ${text.slice(0, 300)}`);
  }
  const data = await res.json();
  return {
    token: data.access_token,
    expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
  };
}

async function fetchMetadataToken() {
  const res = await fetch(`${METADATA_BASE}/instance/service-accounts/default/token`, {
    headers: { 'Metadata-Flavor': 'Google' },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Metadata token error (${res.status}): ${text.slice(0, 300)}`);
  }
  const data = await res.json();
  return {
    token: data.access_token,
    expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
  };
}

async function getAccessToken() {
  if (tokenCache.token && Date.now() < tokenCache.expiresAt - 120_000) {
    return tokenCache.token;
  }
  const saPath = getEnv('GOOGLE_APPLICATION_CREDENTIALS');
  const next = saPath && fs.existsSync(saPath) ? await fetchSaToken(saPath) : await fetchMetadataToken();
  tokenCache = next;
  return next.token;
}

function vertexModelUrl(projectId, location, model, method) {
  const host =
    location === 'global'
      ? 'aiplatform.googleapis.com'
      : `${location}-aiplatform.googleapis.com`;
  const base = `https://${host}/v1/projects/${encodeURIComponent(projectId)}/locations/${encodeURIComponent(location)}/publishers/google/models/${encodeURIComponent(model)}:${method}`;
  return method === 'streamGenerateContent' ? `${base}?alt=sse` : base;
}

function setCorsHeaders(res, origin) {
  if (!origin) return;
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, x-proxy-passcode');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function sendJson(res, status, payload, origin = '') {
  if (origin) setCorsHeaders(res, origin);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

functions.http('helloHttp', async (req, res) => {
  const gcpLocation = getEnv('GCP_LOCATION', 'global');
  const proxyPasscode = getEnv('PROXY_PASSCODE');
  const allowUnauthDev = process.env.ALLOW_UNAUTHENTICATED_DEV === '1';
  const allowedOrigins = parseAllowedOrigins(process.env.ALLOWED_ORIGINS);
  const configuredModels = parseVertexModels(getEnv('VERTEX_MODELS'));

  const pathname = new URL(req.originalUrl || req.url || '/', 'http://localhost').pathname;
  const originHeader =
    typeof req.headers.origin === 'string' ? req.headers.origin.trim().replace(/\/+$/, '') : '';
  const originAllowed = !originHeader || allowedOrigins.has(originHeader);
  const corsOrigin = originAllowed ? originHeader : '';

  if (req.method === 'OPTIONS') {
    if (!originAllowed) {
      sendJson(res, 403, { error: { message: 'Origin not allowed' } });
      return;
    }
    if (originHeader) setCorsHeaders(res, originHeader);
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && pathname === '/health') {
    sendJson(res, 200, { ok: true, provider: 'vertex-ai', location: gcpLocation }, corsOrigin);
    return;
  }

  if (!originAllowed) {
    sendJson(res, 403, { error: { message: 'Origin not allowed' } });
    return;
  }

  if (!proxyPasscode && !allowUnauthDev) {
    sendJson(
      res,
      503,
      { error: { message: 'PROXY_PASSCODE is not configured on server' } },
      corsOrigin,
    );
    return;
  }

  if (proxyPasscode) {
    const passcodeHeader = Array.isArray(req.headers['x-proxy-passcode'])
      ? req.headers['x-proxy-passcode'][0]
      : req.headers['x-proxy-passcode'];
    if (!isValidPasscode(passcodeHeader, proxyPasscode)) {
      sendJson(res, 401, { error: { message: 'Invalid proxy passcode' } }, corsOrigin);
      return;
    }
  }

  if (req.method === 'GET' && pathname === '/v1/models') {
    sendJson(res, 200, { models: configuredModels }, corsOrigin);
    return;
  }

  const modelMatch = pathname.match(/^\/v1\/models\/([^/:]+):(streamGenerateContent|generateContent)$/);
  const isTts = req.method === 'POST' && pathname === '/v1/tts:synthesize';

  if (!(req.method === 'POST' && (modelMatch || isTts))) {
    sendJson(res, 404, { error: { message: 'Not found' } }, corsOrigin);
    return;
  }

  if (modelMatch && !MODEL_NAME_RE.test(modelMatch[1])) {
    sendJson(res, 400, { error: { message: 'Invalid model name' } }, corsOrigin);
    return;
  }

  const bodyBuffer = req.rawBody
    ? Buffer.from(req.rawBody)
    : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}));

  const upstreamAbort = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) upstreamAbort.abort();
  });

  try {
    const [token, projectId] = await Promise.all([getAccessToken(), getProjectId()]);

    if (isTts) {
      const upstream = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'x-goog-user-project': projectId,
          'Content-Type': 'application/json',
        },
        body: bodyBuffer,
        signal: upstreamAbort.signal,
      });
      const text = await upstream.text();
      if (corsOrigin) setCorsHeaders(res, corsOrigin);
      res.writeHead(upstream.status, {
        'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
      });
      res.end(text);
      return;
    }

    const [, model, method] = modelMatch;
    const targetUrl = vertexModelUrl(projectId, gcpLocation, model, method);
    const isStream = method === 'streamGenerateContent';

    const upstream = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(isStream ? { Accept: 'text/event-stream' } : {}),
      },
      body: bodyBuffer,
      signal: upstreamAbort.signal,
    });

    if (corsOrigin) setCorsHeaders(res, corsOrigin);

    if (!upstream.ok || !isStream) {
      const text = await upstream.text();
      res.writeHead(upstream.status, {
        'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
      });
      res.end(text);
      return;
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();

    if (!upstream.body) {
      res.end();
      return;
    }

    for await (const chunk of upstream.body) {
      if (res.writableEnded) break;
      res.write(Buffer.from(chunk));
    }
    if (!res.writableEnded) res.end();
  } catch (err) {
    if (upstreamAbort.signal.aborted || res.writableEnded) return;
    sendJson(
      res,
      502,
      { error: { message: err instanceof Error ? err.message : 'Upstream Vertex AI error' } },
      corsOrigin,
    );
  }
});
