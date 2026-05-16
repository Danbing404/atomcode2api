import test from 'node:test';
import assert from 'node:assert/strict';

import { redactSecrets } from '../src/security.js';

test('redactSecrets removes bearer tokens and known secret fields', () => {
  const input = 'Authorization: Bearer abc.def.ghi access_token = "secret" ANTHROPIC_AUTH_TOKEN=sk-123456789';
  const redacted = redactSecrets(input);

  assert.equal(redacted.includes('abc.def.ghi'), false);
  assert.equal(redacted.includes('"secret"'), false);
  assert.equal(redacted.includes('sk-123456789'), false);
  assert.match(redacted, /Bearer <REDACTED>/);
  assert.match(redacted, /access_token = "<REDACTED>"/);
  assert.match(redacted, /ANTHROPIC_AUTH_TOKEN=<REDACTED>/);
});
