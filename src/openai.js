import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { upstreamFetch } from './upstream.js';

export function sendOpenAIJson(res, payload, status = 200) {
  res.status(status).type('application/json').send(JSON.stringify(payload));
}

export async function proxyOpenAIChatCompletion(req, res, next) {
  try {
    if (req.body?.stream) {
      await proxyOpenAIStream(req.body, res);
      return;
    }

    const upstream = await upstreamFetch('/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body ?? {})
    });

    res.status(upstream.status);
    res.type(upstream.headers.get('content-type') ?? 'application/json');
    res.send(await upstream.text());
  } catch (error) {
    next(error);
  }
}

export async function proxyOpenAIStream(body, res) {
  const upstream = await upstreamFetch('/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(body ?? {})
  });

  res.status(upstream.status);
  res.setHeader('Content-Type', upstream.headers.get('content-type') ?? 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  if (!upstream.ok || !upstream.body) {
    res.write(await upstream.text());
    res.end();
    return;
  }

  await pipeline(upstream.body, res);
}

export function createSseLineTransform(onLine) {
  let buffer = '';
  return new Transform({
    transform(chunk, _encoding, callback) {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      try {
        for (const line of lines) onLine(line);
        callback();
      } catch (error) {
        callback(error);
      }
    },
    flush(callback) {
      try {
        if (buffer) onLine(buffer);
        callback();
      } catch (error) {
        callback(error);
      }
    }
  });
}

