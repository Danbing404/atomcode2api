#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

import { buildCcSwitchProvider } from '../src/ccswitch.js';
import { redactSecrets } from '../src/security.js';

function argValue(name) {
  const prefix = `--${name}=`;
  const hit = process.argv.find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

function candidateDbs() {
  return [
    process.env.CCSWITCH_DB_PATH,
    argValue('db'),
    path.join(os.homedir(), '.cc-switch', 'cc-switch.db'),
    path.join(os.homedir(), '.ccswitch', 'ccswitch.db'),
    process.env.APPDATA && path.join(process.env.APPDATA, 'cc-switch', 'cc-switch.db'),
    process.env.APPDATA && path.join(process.env.APPDATA, 'CCSwitch', 'ccswitch.db')
  ].filter(Boolean);
}

function runSqlite(dbPath, args, input) {
  return spawnSync('sqlite3', [dbPath, ...args], {
    input,
    encoding: 'utf8',
    windowsHide: true
  });
}

function printFallback(provider, reason) {
  const outDir = path.join(process.cwd(), '.atomcode');
  fs.mkdirSync(outDir, { recursive: true });
  const jsonPath = path.join(outDir, 'ccswitch-provider.json');
  const envPath = path.join(outDir, 'ccswitch-provider.env');
  fs.writeFileSync(jsonPath, `${JSON.stringify(provider, null, 2)}\n`);
  fs.writeFileSync(envPath, Object.entries(provider.settings_config.env).map(([key, value]) => `${key}=${value}`).join('\n') + '\n');
  console.log(`CC Switch sqlite upsert skipped: ${reason}`);
  console.log(`Wrote fallback provider JSON: ${jsonPath}`);
  console.log(`Wrote fallback env file: ${envPath}`);
  console.log('Review these files before importing them into CC Switch; keep ANTHROPIC_AUTH_TOKEN local.');
}

function backupDb(dbPath) {
  const backupPath = `${dbPath}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  fs.copyFileSync(dbPath, backupPath);
  return backupPath;
}

function findProviderTable(dbPath) {
  const result = runSqlite(dbPath, ['-json', "select name from sqlite_master where type='table' and lower(name) like '%provider%';"]);
  if (result.status !== 0) return undefined;
  const tables = JSON.parse(result.stdout || '[]').map((row) => row.name);
  return tables.find((name) => /^providers?$/i.test(name)) ?? tables[0];
}

function columnsFor(dbPath, table) {
  const result = runSqlite(dbPath, ['-json', `pragma table_info(${JSON.stringify(table)});`]);
  if (result.status !== 0) return [];
  return JSON.parse(result.stdout || '[]').map((row) => row.name);
}

function upsertProvider(dbPath, provider) {
  const table = findProviderTable(dbPath);
  if (!table) return { ok: false, reason: 'no provider table found' };

  const columns = columnsFor(dbPath, table);
  const has = (name) => columns.includes(name);
  const settings = JSON.stringify(provider.settings_config);
  const meta = JSON.stringify(provider.meta);

  if (has('id') && has('name') && has('app_type') && has('settings_config') && has('meta')) {
    const sql = `
      insert into ${table} (id, app_type, name, settings_config, meta)
      values ($id, $app_type, $name, $settings_config, $meta)
      on conflict(id) do update set
        app_type = excluded.app_type,
        name = excluded.name,
        settings_config = excluded.settings_config,
        meta = excluded.meta;
    `;
    const input = `.param init
.param set $id '${provider.id}'
.param set $app_type '${provider.app_type}'
.param set $name '${provider.name.replace(/'/g, "''")}'
.param set $settings_config '${settings.replace(/'/g, "''")}'
.param set $meta '${meta.replace(/'/g, "''")}'
${sql}`;
    const result = runSqlite(dbPath, [], input);
    return result.status === 0 ? { ok: true, table } : { ok: false, reason: redactSecrets(result.stderr) };
  }

  return { ok: false, reason: `unsupported provider schema in ${table}: ${columns.join(', ')}` };
}

const provider = buildCcSwitchProvider({
  baseUrl: argValue('base-url') ?? process.env.ATOMCODE_GATEWAY_URL ?? 'http://127.0.0.1:15739',
  apiKey: argValue('api-key') ?? process.env.ATOMCODE_LOCAL_API_KEY ?? 'atomcode-local'
});

const sqliteCheck = spawnSync('sqlite3', ['--version'], { encoding: 'utf8', windowsHide: true });
if (sqliteCheck.status !== 0) {
  printFallback(provider, 'sqlite3 CLI not available');
  process.exit(0);
}

const dbPath = candidateDbs().find((file) => fs.existsSync(file));
if (!dbPath) {
  printFallback(provider, 'CC Switch sqlite db not found; pass --db=PATH or set CCSWITCH_DB_PATH');
  process.exit(0);
}

const backupPath = backupDb(dbPath);
const result = upsertProvider(dbPath, provider);
if (!result.ok) {
  printFallback(provider, `${result.reason}; backup preserved at ${backupPath}`);
  process.exit(0);
}

console.log(`Backed up CC Switch db: ${backupPath}`);
console.log(`Upserted provider into ${result.table}: ${provider.name}`);

