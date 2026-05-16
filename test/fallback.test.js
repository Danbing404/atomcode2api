import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';

import { createAtomCodeQueue } from '../src/fallback.js';
import {
  buildFallbackModels,
  createFallbackRouter,
  responsesToPrompt,
  wrapResponsesResult,
  requireFallbackAuth
} from '../src/fallback-route.js';

async function withFallbackServer(fn) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());
  app.locals.fallbackRunner = async (prompt, options) => ({
    text: `pong via ${options.model ?? 'default'}: ${prompt.slice(0, 8)}`,
    stdout: '',
    stderr: ''
  });
  app.use(createFallbackRouter());

  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });

  try {
    const address = server.address();
    await fn(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
}

test('createAtomCodeQueue serializes fallback jobs when concurrency is one', async () => {
  const events = [];
  const queue = createAtomCodeQueue({ concurrency: 1 });
  const makeJob = (name) => queue.add(async () => {
    events.push(`start:${name}`);
    await new Promise((resolve) => setTimeout(resolve, name === 'a' ? 20 : 1));
    events.push(`end:${name}`);
    return name;
  });

  assert.deepEqual(await Promise.all([makeJob('a'), makeJob('b')]), ['a', 'b']);
  assert.deepEqual(events, ['start:a', 'end:a', 'start:b', 'end:b']);
});

test('createAtomCodeQueue clamps invalid concurrency to one', () => {
  const queue = createAtomCodeQueue({ concurrency: 0 });
  assert.equal(queue.stats().concurrency, 1);
});

test('responsesToPrompt accepts string and structured input', () => {
  assert.equal(responsesToPrompt({ input: 'hello' }), 'USER:\nhello');
  assert.equal(
    responsesToPrompt({ input: [{ role: 'user', content: [{ type: 'input_text', text: 'hi' }] }] }),
    'USER:\nhi'
  );
});

test('wrapResponsesResult returns OpenAI Responses-compatible text output', () => {
  const response = wrapResponsesResult('pong', { model: 'claude-sonnet-4-5' }, 'ping');

  assert.equal(response.object, 'response');
  assert.equal(response.model, 'GLM-5.1');
  assert.equal(response.output_text, 'pong');
  assert.equal(response.output[0].content[0].text, 'pong');
});

test('buildFallbackModels exposes local AtomCode fallback models and aliases', () => {
  const models = buildFallbackModels();

  assert.equal(models.object, 'list');
  assert.equal(models.data.some((model) => model.id === 'atomcode-fallback'), true);
  assert.equal(models.data.some((model) => model.id === 'claude-sonnet-4-5'), true);
});

test('requireFallbackAuth allows no key and enforces bearer key when configured', () => {
  assert.equal(requireFallbackAuth({ headers: {} }, ''), true);
  assert.equal(requireFallbackAuth({ headers: { authorization: 'Bearer ok' } }, 'ok'), true);
  assert.equal(requireFallbackAuth({ headers: { 'x-api-key': 'ok' } }, 'ok'), true);
  assert.equal(requireFallbackAuth({ headers: { 'api-key': 'ok' } }, 'ok'), true);
  assert.equal(requireFallbackAuth({ headers: { authorization: 'bad' } }, 'ok'), false);
});

test('fallback router serves OpenAI chat completions through an injectable runner', async () => {
  await withFallbackServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'claude-sonnet-4-5', messages: [{ role: 'user', content: 'ping' }] })
    });
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.equal(payload.object, 'chat.completion');
    assert.equal(payload.model, 'GLM-5.1');
    assert.match(payload.choices[0].message.content, /pong via GLM-5\.1/);
  });
});

test('fallback responses stream degrades to one-shot SSE', async () => {
  await withFallbackServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/v1/responses`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'atomcode-fallback', input: 'ping', stream: true })
    });
    const text = await response.text();

    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/event-stream/);
    assert.match(text, /event: response.created/);
    assert.match(text, /event: response.output_text.delta/);
    assert.match(text, /event: response.completed/);
    assert.match(text, /data: \[DONE\]/);
  });
});

test('fallback router returns OpenAI-style errors for empty prompts', async () => {
  await withFallbackServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [] })
    });
    const payload = await response.json();

    assert.equal(response.status, 400);
    assert.equal(payload.error.type, 'invalid_request_error');
    assert.equal(payload.error.param, 'messages');
    assert.equal(payload.error.code, null);
  });
});
