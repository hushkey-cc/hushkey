import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.env.HUSHKEY_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'hkd-'));
const { doctor, formatDoctor, checkApps } = await import('../src/doctor.js');
const { addSecret } = await import('../src/vault.js');
const { shield } = await import('../src/shield.js');

const fake = () => { const h = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-')); const cwd = path.join(h, 'proj'); fs.mkdirSync(cwd); return { homedir: h, cwd, env: { APPDATA: path.join(h, 'AppData', 'Roaming') } }; };
const put = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof o === 'string' ? o : JSON.stringify(o)); };
const by = (d, area) => d.checks.filter(c => c.area === area);

test('fresh install: core checks pass, notes for keys and apps', async () => {
  const d = await doctor({ ...fake(), platform: 'linux' });
  for (const a of ['Node.js', 'Data folder', 'Vault', 'Shield', 'MCP server']) assert.equal(by(d, a)[0].status, 'ok', a);
  assert.equal(by(d, 'hush_ask')[0].status, 'warn');
  assert.equal(by(d, 'Apps')[0].status, 'warn');
  assert.equal(d.ok, true);
  assert.match(formatDoctor(d), /Ready\. 2 notes/);
});

test('shield self test leaves placeholders exactly as they were', async () => {
  const a = shield('write to ana@example.org');
  const f = path.join(process.env.HUSHKEY_HOME, 'map.enc');
  const before = fs.readFileSync(f);
  await doctor({ ...fake(), platform: 'linux' });
  assert.deepEqual(fs.readFileSync(f), before);
  assert.equal(shield('write to ana@example.org').text, a.text);
});

test('key values never appear, names do', async () => {
  addSecret('anthropic', 'sk-test-VALUE-123456', { hosts: ['api.anthropic.com'], header: 'x-api-key', prefix: '' });
  addSecret('openai', 'sk-other-VALUE-654321', { hosts: ['example.com'] });
  const d = await doctor({ ...fake(), platform: 'linux' });
  const out = JSON.stringify(d) + formatDoctor(d);
  assert.ok(!out.includes('VALUE'));
  assert.match(by(d, 'hush_ask')[0].msg, /ready for: anthropic/);
  assert.ok(by(d, 'hush_ask').some(c => c.status === 'warn' && /openai/.test(c.msg)));
});

test('finds Hushkey in app configs per platform', () => {
  const f = fake();
  const entry = { command: 'npx', args: ['-y', 'github:hushkey-cc/hushkey'] };
  put(path.join(f.env.APPDATA, 'Claude', 'claude_desktop_config.json'), { mcpServers: { hushkey: entry } });
  put(path.join(f.homedir, '.cursor', 'mcp.json'), { mcpServers: { hushkey: { command: 'cmd', args: ['/c', 'npx', '-y', 'github:hushkey-cc/hushkey'] } } });
  const w = checkApps({ ...f, platform: 'win32' });
  assert.equal(w.find(x => x.app === 'Claude Desktop').status, 'warn');
  assert.equal(w.find(x => x.app === 'Cursor').status, 'ok');
  put(path.join(f.homedir, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'), { mcpServers: { hk: entry } });
  assert.equal(checkApps({ ...f, platform: 'darwin' }).find(x => x.app === 'Claude Desktop').status, 'ok');
});

test('broken JSON, VS Code key name, comments', () => {
  const f = fake();
  put(path.join(f.homedir, '.codeium', 'windsurf', 'mcp_config.json'), '{ "mcpServers": { "hushkey": { "command": "npx" } ');
  put(path.join(f.cwd, '.vscode', 'mcp.json'), { mcpServers: { hushkey: { command: 'npx', args: ['github:hushkey-cc/hushkey'] } } });
  let r = checkApps({ ...f, platform: 'linux' });
  assert.equal(r.find(x => x.app === 'Windsurf').status, 'fail');
  assert.match(r.find(x => x.app === 'VS Code (project)').msg, /needs "servers"/);
  put(path.join(f.cwd, '.vscode', 'mcp.json'), '// mine\n{ "servers": { "hushkey": { "type": "stdio", "command": "npx", "args": ["-y", "github:hushkey-cc/hushkey"], }, }, }');
  r = checkApps({ ...f, platform: 'linux' });
  assert.equal(r.find(x => x.app === 'VS Code (project)').status, 'ok');
});

test('old Node is a fail', async () => {
  const d = await doctor({ ...fake(), platform: 'linux', nodeVersion: '16.20.0' });
  assert.equal(by(d, 'Node.js')[0].status, 'fail');
  assert.equal(d.ok, false);
});

test('CLI: doctor and doctor --json', () => {
  const bin = fileURLToPath(new URL('../bin/hushkey-mcp.js', import.meta.url));
  const a = spawnSync(process.execPath, [bin, 'doctor'], { env: process.env, encoding: 'utf8' });
  assert.match(a.stdout, /Hushkey \d+\.\d+\.\d+ doctor/);
  assert.match(a.stdout, /\[ok\]  MCP server/);
  const j = JSON.parse(spawnSync(process.execPath, [bin, 'doctor', '--json'], { env: process.env, encoding: 'utf8' }).stdout);
  assert.match(j.version, /^\d+\.\d+\.\d+$/);
});
