import express from 'express';

import { anthropicToOpenAI, estimateTokenCount, formatAnthropicSse, openAIToAnthropic } from './anthropic.js';
import { resolveModel } from './models.js';
import { runAtomCodePrompt } from './fallback.js';

function contentToText(content) {
  if (content == null) return '';
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part?.type === 'text' || part?.type === 'input_text' || part?.type === 'output_text') return part.text ?? '';
        if (part?.type === 'image_url' || part?.type === 'image') return '[image omitted]';
        if (part?.type === 'tool_result') return contentToText(part.content);
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  return String(content);
}

export function openAIChatToPrompt(body = {}) {
  return (body.messages ?? [])
    .map((message) => {
      const role = message.role ?? 'user';
      const text = contentToText(message.content);
      if (!text) return '';
      return `${role.toUpperCase()}:\n${text}`;
    })
    .filter(Boolean)
    .join('\n\n');
}

export function anthropicMessagesToPrompt(body = {}) {
  const parts = [];
  if (body.system) parts.push(`SYSTEM:\n${contentToText(body.system)}`);
  for (const message of body.messages ?? []) {
    const text = contentToText(message.content);
    if (text) parts.push(`${String(message.role ?? 'user').toUpperCase()}:\n${text}`);
  }
  return parts.join('\n\n');
}

export function responsesToPrompt(body = {}) {
  if (typeof body.input === 'string') return `USER:\n${body.input}`;
  if (Array.isArray(body.input)) {
    return body.input
      .map((item) => {
        const role = item.role ?? 'user';
        const text = contentToText(item.content);
        if (!text) return '';
        return `${String(role).toUpperCase()}:\n${text}`;
      })
      .filter(Boolean)
      .join('\n\n');
  }
  return contentToText(body.input);
}

function usageFor(prompt, text) {
  return {
    prompt_tokens: Math.ceil(prompt.length / 4),
    completion_tokens: Math.ceil(text.length / 4),
    total_tokens: Math.ceil((prompt.length + text.length) / 4)
  };
}

export function buildFallbackModels() {
  const now = Math.floor(Date.now() / 1000);
  const ids = [
    'atomcode-fallback',
    'GLM-5.1',
    'deepseek-v4-flash',
    'Qwen/Qwen3.6-35B-A3B',
    'claude-sonnet-4-5',
    'claude-opus-4-1',
    'claude-haiku-4-5'
  ];
  return {
    object: 'list',
    data: ids.map((id) => ({ id, object: 'model', created: now, owned_by: 'atomcode2api-fallback' }))
  };
}

export function wrapOpenAIChatCompletion(text, body = {}, prompt = '') {
  const model = resolveModel(body.model);
  return {
    id: `chatcmpl-fallback-${Date.now()}`,
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [
      {
        index: 0,
        message: { role: 'assistant', content: text },
        finish_reason: 'stop'
      }
    ],
    usage: usageFor(prompt, text)
  };
}

export function wrapResponsesResult(text, body = {}, prompt = '') {
  const model = resolveModel(body.model === 'atomcode-fallback' ? undefined : body.model);
  return {
    id: `resp-fallback-${Date.now()}`,
    object: 'response',
    created_at: Math.floor(Date.now() / 1000),
    status: 'completed',
    model,
    output_text: text,
    output: [
      {
        id: `msg-fallback-${Date.now()}`,
        type: 'message',
        role: 'assistant',
        status: 'completed',
        content: [{ type: 'output_text', text, annotations: [] }]
      }
    ],
    usage: {
      input_tokens: Math.ceil(prompt.length / 4),
      output_tokens: Math.ceil(text.length / 4),
      total_tokens: Math.ceil((prompt.length + text.length) / 4)
    }
  };
}

export function wrapOpenAISse(openAI) {
  const choice = openAI.choices[0];
  const chunk = {
    id: openAI.id,
    object: 'chat.completion.chunk',
    created: openAI.created,
    model: openAI.model,
    choices: [
      {
        index: choice.index,
        delta: { role: 'assistant', content: choice.message.content },
        finish_reason: 'stop'
      }
    ]
  };
  return `data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`;
}

export function wrapAnthropicSse(anthropic) {
  const text = anthropic.content?.[0]?.text ?? '';
  return [
    formatAnthropicSse('message_start', { type: 'message_start', message: { ...anthropic, content: [], stop_reason: null } }),
    formatAnthropicSse('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }),
    formatAnthropicSse('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }),
    formatAnthropicSse('content_block_stop', { type: 'content_block_stop', index: 0 }),
    formatAnthropicSse('message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: anthropic.usage.output_tokens } }),
    formatAnthropicSse('message_stop', { type: 'message_stop' })
  ].join('');
}

function fallbackOptions(req, body) {
  const requestedModel = body.model === 'atomcode-fallback' ? undefined : body.model;
  const model = requestedModel ?? req.app?.locals?.fallbackModel ?? process.env.ATOMCODE_FALLBACK_MODEL;
  return {
    command: body.command ?? req.app?.locals?.fallbackCommand ?? process.env.ATOMCODE_FALLBACK_COMMAND,
    cwd: body.cwd ?? req.app?.locals?.fallbackCwd ?? process.env.ATOMCODE_FALLBACK_CWD,
    model: model && model !== 'atomcode-fallback' ? resolveModel(model) : undefined,
    provider: body.provider ?? req.app?.locals?.fallbackProvider ?? process.env.ATOMCODE_FALLBACK_PROVIDER,
    timeout: body.timeout ?? req.app?.locals?.fallbackTimeout ?? process.env.ATOMCODE_FALLBACK_TIMEOUT_MS,
    queue: req.app?.locals?.fallbackQueue
  };
}

export function requireFallbackAuth(req, apiKey = process.env.FALLBACK_API_KEY ?? process.env.API_KEY ?? '') {
  if (!apiKey) return true;
  const authorization = req.headers?.authorization ?? req.get?.('authorization') ?? '';
  const headerKey = req.headers?.['x-api-key'] ?? req.get?.('x-api-key') ?? req.headers?.['api-key'] ?? req.get?.('api-key') ?? '';
  return authorization === `Bearer ${apiKey}` || authorization === apiKey || headerKey === apiKey;
}

function enforceFallbackAuth(req, res) {
  if (requireFallbackAuth(req)) return true;
  sendError(res, new Error('Invalid fallback API key'), 401, 'invalid_request_error');
  return false;
}

function writeSse(res, payload) {
  res.status(200);
  res.setHeader('content-type', 'text/event-stream; charset=utf-8');
  res.setHeader('cache-control', 'no-cache');
  res.setHeader('connection', 'keep-alive');
  res.end(payload);
}

function sendError(res, error, status = error?.status ?? 502, type = error?.type ?? 'api_error') {
  res.status(status).json({
    error: {
      message: error.message,
      type,
      param: error?.param ?? null,
      code: error?.code ?? null
    }
  });
}

function fallbackRunner(req) {
  return req.app?.locals?.fallbackRunner ?? runAtomCodePrompt;
}

async function runFallback(req, prompt, options) {
  if (!prompt.trim()) {
    const error = new Error('Request did not contain any text prompt content.');
    error.status = 400;
    error.type = 'invalid_request_error';
    error.param = 'messages';
    throw error;
  }
  return fallbackRunner(req)(prompt, options);
}

export async function handleOpenAIChatCompletion(req, res) {
  try {
    if (!enforceFallbackAuth(req, res)) return;
    const body = req.body ?? {};
    const prompt = openAIChatToPrompt(body);
    const result = await runFallback(req, prompt, fallbackOptions(req, body));
    const openAI = wrapOpenAIChatCompletion(result.text, body, prompt);
    if (body.stream) {
      writeSse(res, wrapOpenAISse(openAI));
      return;
    }
    res.json(openAI);
  } catch (error) {
    sendError(res, error);
  }
}

export async function handleResponses(req, res) {
  try {
    if (!enforceFallbackAuth(req, res)) return;
    const body = req.body ?? {};
    const prompt = responsesToPrompt(body);
    const result = await runFallback(req, prompt, fallbackOptions(req, body));
    const response = wrapResponsesResult(result.text, body, prompt);
    if (body.stream) {
      writeSse(res, [
        `event: response.created\ndata: ${JSON.stringify({ type: 'response.created', response: { ...response, output: [], output_text: '' } })}\n\n`,
        `event: response.output_text.delta\ndata: ${JSON.stringify({ type: 'response.output_text.delta', delta: response.output_text, output_index: 0, content_index: 0 })}\n\n`,
        `event: response.completed\ndata: ${JSON.stringify({ type: 'response.completed', response })}\n\n`,
        'data: [DONE]\n\n'
      ].join(''));
      return;
    }
    res.json(response);
  } catch (error) {
    sendError(res, error);
  }
}

export async function handleAnthropicMessages(req, res) {
  try {
    if (!enforceFallbackAuth(req, res)) return;
    const body = req.body ?? {};
    const prompt = anthropicMessagesToPrompt(body);
    const result = await runFallback(req, prompt, fallbackOptions(req, body));
    const openAI = wrapOpenAIChatCompletion(result.text, anthropicToOpenAI(body), prompt);
    const anthropic = openAIToAnthropic(openAI);
    anthropic.usage.input_tokens = estimateTokenCount(body).input_tokens;
    if (body.stream) {
      writeSse(res, wrapAnthropicSse(anthropic));
      return;
    }
    res.json(anthropic);
  } catch (error) {
    sendError(res, error);
  }
}

export function createFallbackRouter() {
  const router = express.Router();
  router.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'atomcode2api-fallback', backend: 'atomcode-cli' });
  });
  router.get('/v1/models', (_req, res) => {
    if (!enforceFallbackAuth(_req, res)) return;
    res.json(buildFallbackModels());
  });
  router.post('/v1/chat/completions', handleOpenAIChatCompletion);
  router.post('/v1/responses', handleResponses);
  router.post('/v1/messages', handleAnthropicMessages);
  return router;
}

export default createFallbackRouter;
