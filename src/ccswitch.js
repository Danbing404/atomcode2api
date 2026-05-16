import crypto from 'node:crypto';

export function buildCcSwitchProvider({ baseUrl = 'http://127.0.0.1:15739', apiKey = 'atomcode-local' } = {}) {
  return {
    id: crypto.randomUUID(),
    app_type: 'claude',
    name: 'AtomCode Local Gateway',
    settings_config: {
      env: {
        ANTHROPIC_BASE_URL: baseUrl,
        ANTHROPIC_AUTH_TOKEN: apiKey,
        ANTHROPIC_MODEL: 'GLM-5.1',
        ANTHROPIC_DEFAULT_SONNET_MODEL: 'GLM-5.1',
        ANTHROPIC_DEFAULT_OPUS_MODEL: 'GLM-5.1',
        ANTHROPIC_DEFAULT_HAIKU_MODEL: 'deepseek-v4-flash'
      }
    },
    meta: {
      commonConfigEnabled: true,
      endpointAutoSelect: true,
      apiFormat: 'anthropic'
    }
  };
}
