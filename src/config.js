import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function unquote(value) {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseScalar(value) {
  const raw = unquote(value);
  if (/^\d+$/.test(raw)) return Number(raw);
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return raw;
}

export function parseAtomCodeAuth(toml) {
  const out = {};
  for (const line of toml.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z0-9_-]+)\s*=\s*(.+?)\s*$/);
    if (!match) continue;
    const [, key, value] = match;
    if (key === 'access_token') out.accessToken = unquote(value);
    if (key === 'refresh_token') out.refreshToken = unquote(value);
    if (key === 'token_type') out.tokenType = unquote(value);
  }
  return out;
}

export function parseAtomCodeConfig(toml) {
  let defaultProvider;
  let currentProvider = null;
  const providers = [];

  for (const rawLine of toml.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const section = line.match(/^\[providers\.(?:"([^"]+)"|([^\]]+))\]$/);
    if (section) {
      currentProvider = {
        name: section[1] ?? section[2],
        type: undefined,
        model: undefined,
        baseUrl: undefined,
        contextWindow: undefined
      };
      providers.push(currentProvider);
      continue;
    }

    const pair = line.match(/^([A-Za-z0-9_-]+)\s*=\s*(.+)$/);
    if (!pair) continue;
    const [, key, valueText] = pair;
    const value = parseScalar(valueText);

    if (!currentProvider && key === 'default_provider') {
      defaultProvider = String(value);
      continue;
    }

    if (!currentProvider) continue;
    if (key === 'type') currentProvider.type = String(value);
    if (key === 'model') currentProvider.model = String(value);
    if (key === 'base_url') currentProvider.baseUrl = String(value).replace(/\/$/, '');
    if (key === 'context_window') currentProvider.contextWindow = Number(value);
  }

  const selected = providers.find((provider) => provider.name === defaultProvider) ?? providers[0];
  return {
    defaultProvider,
    upstreamBaseUrl: selected?.baseUrl,
    defaultModel: selected?.model,
    providers
  };
}

export function defaultAtomCodeAuthPath() {
  return path.join(os.homedir(), '.atomcode', 'auth.toml');
}

export function defaultAtomCodeConfigPath() {
  return path.join(os.homedir(), '.atomcode', 'config.toml');
}

export function loadAtomCodeAuth(authPath = process.env.ATOMCODE_AUTH_PATH ?? defaultAtomCodeAuthPath()) {
  const auth = parseAtomCodeAuth(fs.readFileSync(authPath, 'utf8'));
  if (!auth.accessToken) {
    throw new Error(`AtomCode access_token not found in ${authPath}; run atomcode login`);
  }
  return auth;
}

export function loadAtomCodeConfig(configPath = process.env.ATOMCODE_CONFIG_PATH ?? defaultAtomCodeConfigPath()) {
  const config = parseAtomCodeConfig(fs.readFileSync(configPath, 'utf8'));
  if (!config.upstreamBaseUrl) {
    config.upstreamBaseUrl = process.env.ATOMCODE_UPSTREAM_BASE_URL ?? 'https://llm-api.atomgit.com/v1';
  }
  return config;
}
