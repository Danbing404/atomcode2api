import test from 'node:test';
import assert from 'node:assert/strict';

import { resolveModel, toAnthropicModels } from '../src/models.js';

test('resolveModel maps Claude aliases to AtomCode models', () => {
  assert.equal(resolveModel('claude-sonnet-4-5'), 'GLM-5.1');
  assert.equal(resolveModel('claude-opus-4-1'), 'GLM-5.1');
  assert.equal(resolveModel('claude-haiku-4-5'), 'deepseek-v4-flash');
  assert.equal(resolveModel('Qwen/Qwen3.6-35B-A3B'), 'Qwen/Qwen3.6-35B-A3B');
});

test('toAnthropicModels preserves upstream ids and adds Claude aliases', () => {
  const result = toAnthropicModels([
    { id: 'GLM-5.1', object: 'model' },
    { id: 'deepseek-v4-flash', object: 'model' }
  ]);

  assert.deepEqual(result.object, 'list');
  assert.deepEqual(result.data.map((model) => model.id), [
    'GLM-5.1',
    'deepseek-v4-flash',
    'claude-sonnet-4-5',
    'claude-opus-4-1',
    'claude-haiku-4-5'
  ]);
});
