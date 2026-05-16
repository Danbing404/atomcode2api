import { resolveModel } from './models.js';

function textFromContent(content) {
  if (content == null) return '';
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (part?.type === 'text') return part.text ?? '';
        if (part?.type === 'tool_result') {
          const toolText = textFromContent(part.content);
          return `Tool result for ${part.tool_use_id}: ${toolText}`;
        }
        if (part?.type === 'image') return '[image omitted]';
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  return String(content);
}

function convertTool(tool) {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description ?? '',
      parameters: tool.input_schema ?? { type: 'object', properties: {} }
    }
  };
}

function convertToolChoice(toolChoice) {
  if (!toolChoice || toolChoice.type === 'auto') return 'auto';
  if (toolChoice.type === 'none') return 'none';
  if (toolChoice.type === 'any') return 'required';
  if (toolChoice.type === 'tool') {
    return { type: 'function', function: { name: toolChoice.name } };
  }
  return undefined;
}

export function anthropicToOpenAI(body) {
  const messages = [];
  if (typeof body.system === 'string' && body.system.trim()) {
    messages.push({ role: 'system', content: body.system });
  } else if (Array.isArray(body.system)) {
    const systemText = textFromContent(body.system);
    if (systemText) messages.push({ role: 'system', content: systemText });
  }

  for (const message of body.messages ?? []) {
    if (message.role === 'user' || message.role === 'assistant' || message.role === 'system') {
      messages.push({ role: message.role, content: textFromContent(message.content) });
    }
  }

  const converted = {
    model: resolveModel(body.model),
    messages,
    max_tokens: body.max_tokens,
    temperature: body.temperature,
    top_p: body.top_p,
    stream: Boolean(body.stream)
  };

  if (Array.isArray(body.tools) && body.tools.length) {
    converted.tools = body.tools.map(convertTool);
    converted.tool_choice = convertToolChoice(body.tool_choice);
  }

  return Object.fromEntries(Object.entries(converted).filter(([, value]) => value !== undefined));
}

function parseToolInput(raw) {
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return { raw };
  }
}

function stopReason(finishReason) {
  if (finishReason === 'tool_calls') return 'tool_use';
  if (finishReason === 'length') return 'max_tokens';
  return 'end_turn';
}

export function openAIToAnthropic(openAI) {
  const choice = openAI.choices?.[0] ?? {};
  const message = choice.message ?? {};
  const content = [];
  if (message.content) content.push({ type: 'text', text: message.content });
  for (const call of message.tool_calls ?? []) {
    content.push({
      type: 'tool_use',
      id: call.id,
      name: call.function?.name,
      input: parseToolInput(call.function?.arguments)
    });
  }

  return {
    id: openAI.id ?? `msg_${Date.now()}`,
    type: 'message',
    role: 'assistant',
    model: openAI.model,
    content,
    stop_reason: stopReason(choice.finish_reason),
    stop_sequence: null,
    usage: {
      input_tokens: openAI.usage?.prompt_tokens ?? 0,
      output_tokens: openAI.usage?.completion_tokens ?? 0
    }
  };
}

export function estimateTokenCount(body) {
  const text = [
    typeof body.system === 'string' ? body.system : textFromContent(body.system),
    ...(body.messages ?? []).map((message) => textFromContent(message.content))
  ].join('');
  return { input_tokens: Math.ceil(text.length / 4) };
}

export function formatAnthropicSse(event, data) {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export function openAIStreamToAnthropicEvents(lines) {
  const events = [];
  let started = false;
  let blockStarted = false;
  let model = 'unknown';
  let id = `msg_${Date.now()}`;

  for (const line of lines) {
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;

    const chunk = JSON.parse(payload);
    id = chunk.id ?? id;
    model = chunk.model ?? model;
    const choice = chunk.choices?.[0] ?? {};
    const delta = choice.delta ?? {};

    if (!started) {
      events.push({
        event: 'message_start',
        data: {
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
        }
      });
      started = true;
    }

    if (typeof delta.content === 'string') {
      if (!blockStarted) {
        events.push({ event: 'content_block_start', data: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } } });
        blockStarted = true;
      }
      if (delta.content) {
        events.push({ event: 'content_block_delta', data: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: delta.content } } });
      }
    }

    if (choice.finish_reason) {
      if (blockStarted) {
        events.push({ event: 'content_block_stop', data: { type: 'content_block_stop', index: 0 } });
      }
      events.push({ event: 'message_delta', data: { type: 'message_delta', delta: { stop_reason: stopReason(choice.finish_reason), stop_sequence: null }, usage: { output_tokens: 0 } } });
      events.push({ event: 'message_stop', data: { type: 'message_stop' } });
    }
  }

  if (!started) {
    events.push({
      event: 'message_start',
      data: { type: 'message_start', message: { id, type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } } }
    });
    events.push({ event: 'message_stop', data: { type: 'message_stop' } });
  }
  return events;
}
