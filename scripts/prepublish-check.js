#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const ignoredDirs = new Set(['node_modules', '.git', '.atomcode']);
const secretPatterns = [
  /access_token\s*=\s*"[^"]+"/i,
  /refresh_token\s*=\s*"[^"]+"/i,
  /"ANTHROPIC_API_KEY"\s*:\s*"(?!<REDACTED>)[^"]+"/i,
  /"ANTHROPIC_AUTH_TOKEN"\s*:\s*"(?!<REDACTED>)[^"]+"/i,
  /Bearer\s+[A-Za-z0-9._-]{20,}/i
];

function walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (ignoredDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    if (entry.isFile()) files.push(full);
  }
  return files;
}

const hits = [];
for (const file of walk(root)) {
  const rel = path.relative(root, file);
  if (rel === 'package-lock.json' || rel.startsWith(`test${path.sep}`)) continue;
  const content = fs.readFileSync(file, 'utf8');
  for (const pattern of secretPatterns) {
    if (pattern.test(content)) hits.push(rel);
  }
}

if (hits.length) {
  console.error('Potential secret patterns found:');
  for (const hit of hits) console.error(`- ${hit}`);
  process.exit(1);
}

console.log('prepublish check passed: no tracked secret patterns found');
