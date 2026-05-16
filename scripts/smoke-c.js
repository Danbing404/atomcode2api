#!/usr/bin/env node
import express from 'express';

import { createFallbackRouter } from '../src/fallback-route.js';

const apiKey = process.env.FALLBACK_API_KEY ?? process.env.API_KEY ?? '';

function authHeaders(extra = {}) {
  return {
    ...extra,
    ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {})
  };
}

async function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function close(server) {
  await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
}

async function postJson(baseUrl, path, body) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: authHeaders({ 'content-type': 'application/json' }),
    body: JSON.stringify(body)
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${path} returned ${response.status}: ${text}`);
  }
  return text ? JSON.parse(text) : {};
}

function assertPong(label, text) {
  if (!/pong/i.test(text ?? '')) {
    throw new Error(`${label} output did not contain pong: ${JSON.stringify(text)}`);
  }
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: process.env.ATOMCODE_BODY_LIMIT ?? '20mb' }));
app.locals.fallbackCwd = process.cwd();
app.locals.fallbackTimeout = process.env.ATOMCODE_FALLBACK_TIMEOUT_MS ?? 300000;
app.locals.fallbackModel = process.env.ATOMCODE_FALLBACK_MODEL;
app.locals.fallbackProvider = process.env.ATOMCODE_FALLBACK_PROVIDER;
app.use(createFallbackRouter());

const server = await listen(app);
const address = server.address();
const baseUrl = `http://127.0.0.1:${address.port}`;

try {
  const models = await fetch(`${baseUrl}/v1/models`, { headers: authHeaders() }).then(async (response) => {
    const payload = await response.json();
    if (!response.ok) throw new Error(`/v1/models returned ${response.status}: ${JSON.stringify(payload)}`);
    return payload;
  });
  if (!models.data?.some((model) => model.id === 'atomcode-fallback')) {
    throw new Error('/v1/models did not include atomcode-fallback');
  }

  const chatStream = await fetch(`${baseUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: authHeaders({ 'content-type': 'application/json' }),
    body: JSON.stringify({
      model: 'atomcode-fallback',
      stream: true,
      messages: [{ role: 'user', content: 'Reply with exactly: pong' }]
    })
  });
  const chatSse = await chatStream.text();
  if (!chatStream.ok || !/data: \[DONE\]/.test(chatSse)) {
    throw new Error(`/v1/chat/completions stream failed with ${chatStream.status}: ${chatSse}`);
  }
  assertPong('/v1/chat/completions stream', chatSse);

  console.log(`C route smoke passed against ${baseUrl}: models and chat stream reached atomcode -p.`);
} catch (error) {
  console.error(`C route smoke failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await close(server);
}
