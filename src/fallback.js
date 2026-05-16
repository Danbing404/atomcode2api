import { spawn } from 'node:child_process';

const DEFAULT_TIMEOUT_MS = 120000;
const RATE_LIMIT_RE = /\[Rate limited\s+[-—]\s+retrying in \d+s\.\.\.\]/gi;

export function createAtomCodeQueue({ concurrency = Number(process.env.ATOMCODE_FALLBACK_CONCURRENCY ?? 1) } = {}) {
  const limit = Math.max(1, Math.floor(Number(concurrency) || 1));
  let active = 0;
  const pending = [];

  const drain = () => {
    while (active < limit && pending.length) {
      const item = pending.shift();
      active += 1;
      Promise.resolve()
        .then(item.job)
        .then(item.resolve, item.reject)
        .finally(() => {
          active -= 1;
          drain();
        });
    }
  };

  return {
    add(job) {
      return new Promise((resolve, reject) => {
        pending.push({ job, resolve, reject });
        drain();
      });
    },
    stats() {
      return { active, pending: pending.length, concurrency: limit };
    }
  };
}

export const defaultAtomCodeQueue = createAtomCodeQueue();

function normalizeTimeout(timeout) {
  const value = Number(timeout);
  if (!Number.isFinite(value) || value <= 0) return DEFAULT_TIMEOUT_MS;
  return value;
}

export function redactStderr(stderr = '') {
  return String(stderr)
    .replace(/(access_token\s*=\s*")[^"]+(")/gi, '$1[redacted]$2')
    .replace(/(refresh_token\s*=\s*")[^"]+(")/gi, '$1[redacted]$2')
    .replace(/(authorization:\s*bearer\s+)[^\s]+/gi, '$1[redacted]')
    .replace(/(api[_-]?key\s*[=:]\s*)[^\s]+/gi, '$1[redacted]')
    .replace(/\b(?:sk|ak)-[A-Za-z0-9_-]{12,}\b/g, '[redacted]');
}

function friendlyAtomCodeError(error, stderr) {
  const redacted = redactStderr(stderr).trim();
  const lower = `${error?.message ?? ''}\n${redacted}`.toLowerCase();

  if (error?.code === 'ENOENT') {
    return new Error('atomcode command not found. Install AtomCode CLI and make sure atomcode is on PATH.');
  }

  if (
    lower.includes('not logged in') ||
    lower.includes('login') ||
    lower.includes('unauthorized') ||
    lower.includes('authentication') ||
    lower.includes('auth')
  ) {
    return new Error(`AtomCode is not logged in or credentials are invalid. Run atomcode login.${redacted ? `\n${redacted}` : ''}`);
  }

  if (redacted) return new Error(redacted);
  return new Error(error?.message || 'atomcode -p failed');
}

function cleanAtomCodeStdout(stdout = '') {
  return String(stdout).replace(RATE_LIMIT_RE, '').trim();
}

export function buildAtomCodeArgs(prompt, options = {}) {
  const args = [
    '-p',
    prompt,
    '--max-turns',
    '1',
    '--disable-tools',
    'bash,web_fetch',
    '--no-telemetry'
  ];

  if (options.model) args.push('--model', String(options.model));
  if (options.provider) args.push('--provider', String(options.provider));
  return args;
}

function runAtomCodePromptNow(prompt, options = {}) {
  if (typeof prompt !== 'string' || !prompt.trim()) {
    return Promise.reject(new Error('fallback prompt must be a non-empty string'));
  }

  const timeoutMs = normalizeTimeout(options.timeout ?? options.timeoutMs);
  const command = options.command ?? 'atomcode';
  const args = buildAtomCodeArgs(prompt, options);

  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd ?? process.cwd(),
      windowsHide: true,
      env: { ...process.env, ...(options.env ?? {}) }
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGTERM');
      reject(new Error(`atomcode -p timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk) => {
      stderr += chunk;
    });

    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(friendlyAtomCodeError(error, stderr));
    });

    child.on('close', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);

      if (code === 0) {
        resolve({ text: stdout.trim(), stdout, stderr: redactStderr(stderr), code, signal });
        return;
      }

      const error = friendlyAtomCodeError(new Error(`atomcode -p exited with code ${code}`), stderr);
      error.code = code;
      error.signal = signal;
      reject(error);
    });
  });
}

async function runAtomCodePromptWithRetries(prompt, options = {}) {
  const retries = Number(options.retries ?? process.env.ATOMCODE_FALLBACK_RETRIES ?? 2);
  let lastResult;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    lastResult = await runAtomCodePromptNow(prompt, options);
    const text = cleanAtomCodeStdout(lastResult.text);
    if (text) return { ...lastResult, text };
    if (attempt < retries) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
  return { ...lastResult, text: cleanAtomCodeStdout(lastResult?.text ?? '') };
}

export function runAtomCodePrompt(prompt, options = {}) {
  const queue = options.queue ?? defaultAtomCodeQueue;
  return queue.add(() => runAtomCodePromptWithRetries(prompt, options));
}
