#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

import { loadAtomCodeAuth, loadAtomCodeConfig } from '../src/config.js';
import { redactSecrets } from '../src/security.js';

const outDir = path.join(process.cwd(), '.atomcode');
const providerPath = path.join(outDir, 'atomcode-direct-ccswitch-provider.json');
const settingsPath = path.join(outDir, 'atomcode-direct-ccswitch-settings.json');
const configJsonPath = path.join(outDir, 'atomcode-direct-ccswitch-config-json.json');
const metaPath = path.join(outDir, 'atomcode-direct-ccswitch-meta.json');
const redactedPath = path.join(outDir, 'atomcode-direct-ccswitch-provider.redacted.json');
const redactedSettingsPath = path.join(outDir, 'atomcode-direct-ccswitch-settings.redacted.json');
const redactedConfigJsonPath = path.join(outDir, 'atomcode-direct-ccswitch-config-json.redacted.json');
const envPath = path.join(outDir, 'atomcode-direct-ccswitch-provider.env');

function directProvider() {
  const auth = loadAtomCodeAuth();
  const config = loadAtomCodeConfig();
  const baseUrl = (process.env.ATOMCODE_DIRECT_BASE_URL ?? config.upstreamBaseUrl ?? 'https://llm-api.atomgit.com/v1').replace(/\/$/, '');
  const model = process.env.ATOMCODE_DIRECT_MODEL ?? config.defaultModel ?? 'GLM-5.1';
  const token = auth.accessToken;

  return {
    id: process.env.ATOMCODE_DIRECT_PROVIDER_ID ?? crypto.randomUUID(),
    app_type: 'claude',
    name: process.env.ATOMCODE_DIRECT_PROVIDER_NAME ?? 'AtomCode Direct Upstream',
    settings_config: {
      env: {
        ANTHROPIC_BASE_URL: `${baseUrl}/chat/completions`,
        ANTHROPIC_API_KEY: token,
        ANTHROPIC_MODEL: model,
        ANTHROPIC_DEFAULT_SONNET_MODEL: model,
        ANTHROPIC_DEFAULT_OPUS_MODEL: model,
        ANTHROPIC_DEFAULT_HAIKU_MODEL: process.env.ATOMCODE_DIRECT_HAIKU_MODEL ?? 'deepseek-v4-flash',
        API_TIMEOUT_MS: process.env.API_TIMEOUT_MS ?? '3000000',
        DISABLE_AUTOUPDATER: '1'
      },
      skipDangerousModePermissionPrompt: true
    },
    meta: {
      commonConfigEnabled: true,
      endpointAutoSelect: true,
      apiFormat: 'openai_chat',
      apiKeyField: 'ANTHROPIC_API_KEY',
      isFullUrl: true
    }
  };
}

function envText(provider) {
  return Object.entries(provider.settings_config.env)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n') + '\n';
}

fs.mkdirSync(outDir, { recursive: true });
const provider = directProvider();
fs.writeFileSync(providerPath, `${JSON.stringify(provider, null, 2)}\n`, { encoding: 'utf8' });
fs.writeFileSync(settingsPath, `${JSON.stringify(provider.settings_config, null, 2)}\n`, { encoding: 'utf8' });
fs.writeFileSync(configJsonPath, `${JSON.stringify(provider.settings_config, null, 2)}\n`, { encoding: 'utf8' });
fs.writeFileSync(metaPath, `${JSON.stringify(provider.meta, null, 2)}\n`, { encoding: 'utf8' });
fs.writeFileSync(redactedPath, `${redactSecrets(JSON.stringify(provider, null, 2))}\n`, { encoding: 'utf8' });
fs.writeFileSync(redactedSettingsPath, `${redactSecrets(JSON.stringify(provider.settings_config, null, 2))}\n`, { encoding: 'utf8' });
fs.writeFileSync(redactedConfigJsonPath, `${redactSecrets(JSON.stringify(provider.settings_config, null, 2))}\n`, { encoding: 'utf8' });
fs.writeFileSync(envPath, envText(provider), { encoding: 'utf8' });

console.log(`Wrote direct CC Switch provider JSON: ${providerPath}`);
console.log(`Wrote settings_config-only JSON: ${settingsPath}`);
console.log(`Wrote CC Switch config editor JSON: ${configJsonPath}`);
console.log(`Wrote CC Switch meta reference JSON: ${metaPath}`);
console.log(`Wrote redacted preview: ${redactedPath}`);
console.log(`Wrote redacted settings preview: ${redactedSettingsPath}`);
console.log(`Wrote redacted config editor preview: ${redactedConfigJsonPath}`);
console.log(`Wrote env file: ${envPath}`);
console.log('Sensitive token was written only to local files; it was not printed.');
