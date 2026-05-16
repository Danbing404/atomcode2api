export function redactSecrets(value) {
  return String(value)
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer <REDACTED>')
    .replace(/(access_token|refresh_token|api[_-]?key|token|secret|password|ANTHROPIC_AUTH_TOKEN|ANTHROPIC_API_KEY|OPENAI_API_KEY|API_KEY)\s*=\s*"[^"]*"/gi, '$1 = "<REDACTED>"')
    .replace(/"((?:access_token|refresh_token|api[_-]?key|token|secret|password|ANTHROPIC_AUTH_TOKEN|ANTHROPIC_API_KEY|OPENAI_API_KEY|API_KEY))"\s*:\s*"[^"]*"/gi, '"$1": "<REDACTED>"')
    .replace(/(ANTHROPIC_AUTH_TOKEN|ANTHROPIC_API_KEY|OPENAI_API_KEY|API_KEY)=\S+/g, '$1=<REDACTED>')
    .replace(/sk-[A-Za-z0-9_-]{6,}/g, '<REDACTED>');
}

export function safeError(error) {
  return redactSecrets(error?.stack || error?.message || error);
}
