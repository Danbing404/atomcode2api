import test from 'node:test';
import assert from 'node:assert/strict';

import { buildCcSwitchProvider } from '../src/ccswitch.js';

test('buildCcSwitchProvider creates Claude env settings for the local gateway', () => {
  const provider = buildCcSwitchProvider({ baseUrl: 'http://127.0.0.1:15739', apiKey: 'atomcode-local' });

  assert.equal(provider.app_type, 'claude');
  assert.equal(provider.name, 'AtomCode Local Gateway');
  assert.equal(provider.meta.apiFormat, 'anthropic');
  assert.equal(provider.settings_config.env.ANTHROPIC_BASE_URL, 'http://127.0.0.1:15739');
  assert.equal(provider.settings_config.env.ANTHROPIC_AUTH_TOKEN, 'atomcode-local');
  assert.equal(provider.settings_config.env.ANTHROPIC_MODEL, 'GLM-5.1');
});
