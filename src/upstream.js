import { loadAtomCodeAuth, loadAtomCodeConfig } from './config.js';
import { safeError } from './security.js';

export const ATOMCODE_USER_AGENT = 'atomcode/4.22.2';
export const DEFAULT_UPSTREAM_BASE_URL = 'https://llm-api.atomgit.com/v1';

function joinUrl(baseUrl, endpoint) {
  return `${String(baseUrl).replace(/\/$/, '')}/${String(endpoint).replace(/^\//, '')}`;
}

export function loadUpstreamContext() {
  const auth = loadAtomCodeAuth();
  const config = loadAtomCodeConfig();
  return {
    accessToken: auth.accessToken,
    baseUrl: config.upstreamBaseUrl ?? process.env.ATOMCODE_UPSTREAM_BASE_URL ?? DEFAULT_UPSTREAM_BASE_URL,
    defaultModel: config.defaultModel,
    providers: config.providers ?? []
  };
}

export function upstreamHeaders(accessToken, extra = {}) {
  return {
    Authorization: `Bearer ${accessToken}`,
    'User-Agent': ATOMCODE_USER_AGENT,
    ...extra
  };
}

export async function upstreamFetch(endpoint, init = {}, context = loadUpstreamContext()) {
  const headers = upstreamHeaders(context.accessToken, init.headers);
  const timeoutMs = Number(init.timeoutMs ?? process.env.ATOMCODE_UPSTREAM_TIMEOUT_MS ?? 120000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(joinUrl(context.baseUrl, endpoint), {
      ...init,
      headers,
      signal: init.signal ?? controller.signal
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      const timeoutError = new Error(`AtomCode upstream timed out after ${timeoutMs}ms`);
      timeoutError.status = 504;
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function proxyJson(endpoint, body, context) {
  const response = await upstreamFetch(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    },
    context
  );

  const text = await response.text();
  const contentType = response.headers.get('content-type') ?? 'application/json';
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: { message: text } };
  }

  if (!response.ok) {
    const message = data?.error?.message ?? data?.message ?? response.statusText;
    const error = new Error(safeError(message));
    error.status = response.status;
    error.payload = data;
    throw error;
  }

  return { data, contentType, status: response.status };
}
