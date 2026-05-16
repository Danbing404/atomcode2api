import test from 'node:test';
import assert from 'node:assert/strict';

import { parseAtomCodeAuth, parseAtomCodeConfig } from '../src/config.js';

test('parseAtomCodeAuth extracts OAuth fields without extra TOML dependencies', () => {
  const auth = [
    'access_token = "abc.def"',
    'refresh_token = "refresh.secret"',
    'token_type = "Bearer"',
    '',
    '[user]',
    'username = "Echo_Sup"'
  ].join('\n');

  assert.deepEqual(parseAtomCodeAuth(auth), {
    accessToken: 'abc.def',
    refreshToken: 'refresh.secret',
    tokenType: 'Bearer'
  });
});

test('parseAtomCodeConfig extracts provider defaults and available models', () => {
  const config = [
    'default_provider = "AtomGit-GLM-5.1"',
    '',
    '[providers."AtomGit-GLM-5.1"]',
    'type = "openai"',
    'model = "GLM-5.1"',
    'base_url = "https://llm-api.atomgit.com/v1"',
    'context_window = 64000',
    '',
    '[providers.AtomGit-deepseek-v4-flash]',
    'type = "openai"',
    'model = "deepseek-v4-flash"',
    'base_url = "https://llm-api.atomgit.com/v1"'
  ].join('\n');

  assert.deepEqual(parseAtomCodeConfig(config), {
    defaultProvider: 'AtomGit-GLM-5.1',
    upstreamBaseUrl: 'https://llm-api.atomgit.com/v1',
    defaultModel: 'GLM-5.1',
    providers: [
      {
        name: 'AtomGit-GLM-5.1',
        type: 'openai',
        model: 'GLM-5.1',
        baseUrl: 'https://llm-api.atomgit.com/v1',
        contextWindow: 64000
      },
      {
        name: 'AtomGit-deepseek-v4-flash',
        type: 'openai',
        model: 'deepseek-v4-flash',
        baseUrl: 'https://llm-api.atomgit.com/v1',
        contextWindow: undefined
      }
    ]
  });
});
