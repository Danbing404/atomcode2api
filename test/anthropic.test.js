import test from 'node:test';
import assert from 'node:assert/strict';

import {
  anthropicToOpenAI,
  openAIToAnthropic,
  openAIStreamToAnthropicEvents,
  estimateTokenCount
} from '../src/anthropic.js';

test('anthropicToOpenAI converts text messages, system prompt, tools, and model aliases', () => {
  const result = anthropicToOpenAI({
    model: 'claude-sonnet-4-5',
    system: 'Be terse.',
    messages: [
      { role: 'user', content: [{ type: 'text', text: 'hello' }] },
      { role: 'assistant', content: 'hi' }
    ],
    tools: [
      {
        name: 'read_file',
        description: 'Read a file',
        input_schema: { type: 'object', properties: { path: { type: 'string' } } }
      }
    ],
    tool_choice: { type: 'auto' },
    max_tokens: 100,
    temperature: 0.2,
    stream: true
  });

  assert.equal(result.model, 'GLM-5.1');
  assert.equal(result.max_tokens, 100);
  assert.equal(result.stream, true);
  assert.deepEqual(result.messages, [
    { role: 'system', content: 'Be terse.' },
    { role: 'user', content: 'hello' },
    { role: 'assistant', content: 'hi' }
  ]);
  assert.equal(result.tools[0].type, 'function');
  assert.equal(result.tool_choice, 'auto');
});

test('openAIToAnthropic converts assistant text and tool calls', () => {
  const result = openAIToAnthropic({
    id: 'chatcmpl-1',
    model: 'GLM-5.1',
    choices: [
      {
        finish_reason: 'tool_calls',
        message: {
          role: 'assistant',
          content: 'Need a file.',
          tool_calls: [
            {
              id: 'call_1',
              type: 'function',
              function: { name: 'read_file', arguments: '{"path":"a.txt"}' }
            }
          ]
        }
      }
    ],
    usage: { prompt_tokens: 5, completion_tokens: 7 }
  });

  assert.equal(result.type, 'message');
  assert.equal(result.role, 'assistant');
  assert.equal(result.stop_reason, 'tool_use');
  assert.deepEqual(result.usage, { input_tokens: 5, output_tokens: 7 });
  assert.deepEqual(result.content, [
    { type: 'text', text: 'Need a file.' },
    { type: 'tool_use', id: 'call_1', name: 'read_file', input: { path: 'a.txt' } }
  ]);
});

test('openAIStreamToAnthropicEvents converts OpenAI SSE chunks to Anthropic SSE events', () => {
  const events = openAIStreamToAnthropicEvents([
    'data: {"id":"chatcmpl-1","model":"GLM-5.1","choices":[{"index":0,"delta":{"role":"assistant","content":""}}]}',
    'data: {"id":"chatcmpl-1","model":"GLM-5.1","choices":[{"index":0,"delta":{"content":"pong"}}]}',
    'data: {"id":"chatcmpl-1","model":"GLM-5.1","choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}',
    'data: [DONE]'
  ]);

  assert.equal(events[0].event, 'message_start');
  assert.equal(events[1].event, 'content_block_start');
  assert.equal(events[2].event, 'content_block_delta');
  assert.deepEqual(events[2].data.delta, { type: 'text_delta', text: 'pong' });
  assert.equal(events.at(-1).event, 'message_stop');
});

test('estimateTokenCount returns a conservative text estimate', () => {
  assert.equal(estimateTokenCount({ system: 'abcd', messages: [{ content: 'efgh' }] }).input_tokens, 2);
});
