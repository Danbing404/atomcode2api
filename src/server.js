import express from 'express';
import { fileURLToPath } from 'node:url';

import { anthropicToOpenAI, estimateTokenCount, formatAnthropicSse, openAIToAnthropic } from './anthropic.js';
import { createFallbackRouter, handleAnthropicMessages as handleFallbackAnthropicMessages, handleOpenAIChatCompletion as handleFallbackOpenAIChatCompletion } from './fallback-route.js';
import { toAnthropicModels } from './models.js';
import { proxyOpenAIChatCompletion } from './openai.js';
import { loadUpstreamContext, proxyJson, upstreamFetch } from './upstream.js';
import { safeError } from './security.js';

export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 15739;

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

function openAIError(error, status = 500) {
  return {
    error: {
      message: safeError(error?.message ?? error),
      type: 'atomcode_gateway_error',
      code: error?.code ?? null
    }
  };
}

async function fetchOpenAIModels() {
  const response = await upstreamFetch('/models', { method: 'GET' });
  const payload = await response.json();
  if (!response.ok) {
    const error = new Error(payload?.error?.message ?? response.statusText);
    error.status = response.status;
    throw error;
  }
  return payload;
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: process.env.ATOMCODE_BODY_LIMIT ?? '20mb' }));

  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'atomcode2api', upstream: 'https://llm-api.atomgit.com/v1' });
  });

  app.get('/v1/models', asyncHandler(async (req, res) => {
    const models = await fetchOpenAIModels();
    const wantsAnthropic = String(req.get('anthropic-version') ?? '').length > 0 || req.query.format === 'anthropic';
    res.json(wantsAnthropic ? toAnthropicModels(models.data ?? []) : models);
  }));

  app.use('/fallback', createFallbackRouter());

  app.post('/v1/chat/completions', (req, res, next) => {
    if (req.query.fallback === '1' || req.get('x-atomcode-fallback') === '1') {
      handleFallbackOpenAIChatCompletion(req, res);
      return;
    }
    proxyOpenAIChatCompletion(req, res, next);
  });

  app.post('/v1/messages/count_tokens', (req, res) => {
    res.json(estimateTokenCount(req.body ?? {}));
  });

  app.post('/v1/messages', asyncHandler(async (req, res) => {
    if (req.query.fallback === '1' || req.get('x-atomcode-fallback') === '1') {
      await handleFallbackAnthropicMessages(req, res);
      return;
    }

    const openAIBody = anthropicToOpenAI(req.body ?? {});
    if (req.body?.stream) {
      await proxyAnthropicStream(openAIBody, res);
      return;
    }

    const { data } = await proxyJson('/chat/completions', openAIBody, loadUpstreamContext());
    res.json(openAIToAnthropic(data));
  }));

  app.use((error, _req, res, _next) => {
    const status = error?.status && Number.isInteger(error.status) ? error.status : 500;
    res.status(status).json(openAIError(error, status));
  });

  return app;
}

async function proxyAnthropicStream(openAIBody, res) {
  const upstream = await upstreamFetch('/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify({ ...openAIBody, stream: true })
  });

  res.status(upstream.status);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  if (!upstream.ok || !upstream.body) {
    const text = await upstream.text();
    res.write(formatAnthropicSse('error', { type: 'error', error: { type: 'api_error', message: safeError(text || upstream.statusText) } }));
    res.end();
    return;
  }

  const decoder = new TextDecoder();
  const writeEvent = createAnthropicStreamWriter(res);
  let buffer = '';
  for await (const chunk of upstream.body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) writeEvent(line);
  }

  if (buffer) {
    writeEvent(buffer);
  }
  writeEvent('data: [DONE]');
  res.end();
}

function createAnthropicStreamWriter(res) {
  let started = false;
  let blockStarted = false;
  let stopped = false;
  let id = `msg_${Date.now()}`;
  let model = 'unknown';

  const write = (event, data) => res.write(formatAnthropicSse(event, data));
  const ensureStarted = () => {
    if (started) return;
    write('message_start', {
      type: 'message_start',
      message: {
        id,
        type: 'message',
        role: 'assistant',
        model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 0, output_tokens: 0 }
      }
    });
    started = true;
  };
  const ensureBlock = () => {
    if (blockStarted) return;
    write('content_block_start', {
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'text', text: '' }
    });
    blockStarted = true;
  };
  const stopReason = (finishReason) => {
    if (finishReason === 'tool_calls') return 'tool_use';
    if (finishReason === 'length') return 'max_tokens';
    return 'end_turn';
  };
  const finish = (reason = 'stop') => {
    if (stopped) return;
    ensureStarted();
    if (blockStarted) write('content_block_stop', { type: 'content_block_stop', index: 0 });
    write('message_delta', {
      type: 'message_delta',
      delta: { stop_reason: stopReason(reason), stop_sequence: null },
      usage: { output_tokens: 0 }
    });
    write('message_stop', { type: 'message_stop' });
    stopped = true;
  };

  return (line) => {
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload) return;
    if (payload === '[DONE]') {
      finish();
      return;
    }

    const chunk = JSON.parse(payload);
    id = chunk.id ?? id;
    model = chunk.model ?? model;
    const choice = chunk.choices?.[0] ?? {};
    const delta = choice.delta ?? {};
    ensureStarted();

    if (typeof delta.content === 'string') {
      ensureBlock();
      if (delta.content) {
        write('content_block_delta', {
          type: 'content_block_delta',
          index: 0,
          delta: { type: 'text_delta', text: delta.content }
        });
      }
    }

    if (choice.finish_reason) finish(choice.finish_reason);
  };
}

export function startServer() {
  const host = process.env.HOST ?? process.env.ATOMCODE_HOST ?? DEFAULT_HOST;
  const port = Number(process.env.PORT ?? process.env.ATOMCODE_PORT ?? DEFAULT_PORT);
  const app = createApp();
  return app.listen(port, host, () => {
    console.log(`AtomCode gateway listening on http://${host}:${port}`);
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  startServer();
}
