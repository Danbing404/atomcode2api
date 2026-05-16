#!/usr/bin/env node
import assert from 'node:assert/strict';

import { createApp } from '../src/server.js';

function listen(app) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
    server.on('error', reject);
  });
}

async function readJson(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Expected JSON, got ${response.status}: ${text.slice(0, 200)}`);
  }
}

const server = await listen(createApp());
try {
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const health = await fetch(`${baseUrl}/health`);
  assert.equal(health.status, 200);
  assert.equal((await health.json()).ok, true);

  const models = await fetch(`${baseUrl}/v1/models`);
  assert.equal(models.status, 200);
  const modelsJson = await readJson(models);
  assert.equal(Array.isArray(modelsJson.data), true);
  assert.equal(modelsJson.data.some((model) => model.id === 'GLM-5.1'), true);

  const message = await fetch(`${baseUrl}/v1/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'claude-sonnet-4-5',
      messages: [{ role: 'user', content: 'Reply with exactly: pong' }],
      max_tokens: 16,
      temperature: 0
    })
  });
  assert.equal(message.status, 200);
  const messageJson = await readJson(message);
  const text = messageJson.content?.find((part) => part.type === 'text')?.text ?? '';
  assert.match(text, /\bpong\b/i);

  console.log('AB route smoke passed: /v1/models and /v1/messages reached AtomCode upstream');
} finally {
  await new Promise((resolve) => server.close(resolve));
}
