export const MODEL_ALIASES = {
  'claude-sonnet-4-5': 'GLM-5.1',
  'claude-opus-4-1': 'GLM-5.1',
  'claude-haiku-4-5': 'deepseek-v4-flash'
};

export function resolveModel(model) {
  return MODEL_ALIASES[model] ?? model ?? 'GLM-5.1';
}

function anthropicModel(id) {
  return {
    id,
    type: 'model',
    display_name: id,
    created_at: '2026-01-01T00:00:00Z'
  };
}

export function toAnthropicModels(openAIModels = []) {
  const ids = [];
  for (const model of openAIModels) {
    const id = typeof model === 'string' ? model : model?.id;
    if (id && !ids.includes(id)) ids.push(id);
  }
  for (const alias of Object.keys(MODEL_ALIASES)) {
    if (!ids.includes(alias)) ids.push(alias);
  }
  return { object: 'list', data: ids.map(anthropicModel) };
}
