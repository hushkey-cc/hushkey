import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.env.HUSHKEY_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'hka-'));
const { addSecret, setApproveRule, listSecrets } = await import('../src/vault.js');
const { needsApproval, listPending, decide, terminalGate } = await import('../src/approve.js');
const { callTool, handle, session } = await import('../src/server.js');
const { receipts } = await import('../src/receipts.js');

let sent = 0;
const fetch = async () => { sent++; return new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } }); };
const parse = r => JSON.parse(r.content[0].text);
const KEY = 'sk_test_SECRETVALUE_123';

addSecret('stripe', KEY, { hosts: ['api.stripe.com'], approve: 'write' });
addSecret('gh', 'ghp_OTHERSECRET_456', { hosts: ['api.github.com'] });

test('rules', () => {
  assert.equal(needsApproval('off', 'DELETE'), false);
  assert.equal(needsApproval('write', 'GET'), false);
  assert.equal(needsApproval('write', 'post'), true);
  assert.equal(needsApproval('all', 'GET'), true);
  assert.deepEqual(listSecrets().map(s => s.approve), ['write', 'off']);
  assert.throws(() => addSecret('x', 'abcdefgh', { hosts: ['a.com'], approve: 'maybe' }));
});

test('GET passes, POST waits, approve once, then the same request goes', async () => {
  sent = 0;
  assert.equal(parse(await callTool('hush_use', { secret: 'stripe', url: 'https://api.stripe.com/v1/balance' }, { fetch })).status, 200);
  const args = { secret: 'stripe', method: 'POST', url: 'https://api.stripe.com/v1/refunds', body: { charge: 'ch_1' } };
  const w = await callTool('hush_use', args, { fetch });
  assert.equal(w.isError, true);
  const j = parse(w);
  assert.equal(j.approval_needed, true);
  assert.match(j.tell_the_user, /hushkey-mcp approve [A-Z2-9]{6}/);
  assert.ok(!w.content[0].text.includes('SECRETVALUE'));
  assert.equal(sent, 1);
  // asking again gives the same code, not a new one
  assert.equal(parse(await callTool('hush_use', args, { fetch })).code, j.code);
  assert.equal(listPending().length, 1);
  // a different request is not covered by this approval
  decide(j.code, true);
  const other = await callTool('hush_use', { ...args, body: { charge: 'ch_2' } }, { fetch });
  assert.equal(parse(other).approval_needed, true);
  assert.equal(sent, 1);
  // the approved one goes, exactly once
  assert.equal(parse(await callTool('hush_use', args, { fetch })).status, 200);
  assert.equal(sent, 2);
  assert.equal(parse(await callTool('hush_use', args, { fetch })).approval_needed, true);
});

test('deny and expiry', () => {
  const req = { tool: 'hush_use', key: 'stripe', method: 'DELETE', url: 'https://api.stripe.com/v1/x' };
  const a = terminalGate(req);
  assert.equal(decide(a.code, false).status, 'denied');
  assert.equal(decide(a.code, true), null);
  const b = terminalGate(req, 1000);
  assert.equal(listPending(1000 + 11 * 60 * 1000).find(x => x.code === b.code), undefined);
});

test('app prompt (elicitation): allow, decline, falls back if the app cannot ask', async () => {
  sent = 0;
  const args = { secret: 'stripe', method: 'POST', url: 'https://api.stripe.com/v1/payouts', body: 'amount=5' };
  let asked = '';
  const yes = await callTool('hush_use', args, { fetch, elicit: async m => { asked = m; return true; } });
  assert.equal(parse(yes).status, 200);
  assert.match(asked, /POST https:\/\/api\.stripe\.com\/v1\/payouts with key "stripe"/);
  assert.ok(!asked.includes('SECRETVALUE'));
  const no = parse(await callTool('hush_use', args, { fetch, elicit: async () => false }));
  assert.match(no.reason, /declined/);
  const fb = parse(await callTool('hush_use', args, { fetch, elicit: async () => { throw new Error('no'); } }));
  assert.equal(fb.approval_needed, true);
  assert.equal(sent, 1);
});

test('keys without a rule work as before', async () => {
  sent = 0;
  assert.equal(parse(await callTool('hush_use', { secret: 'gh', method: 'POST', url: 'https://api.github.com/x' }, { fetch })).status, 200);
  setApproveRule('gh', 'all');
  assert.equal(parse(await callTool('hush_use', { secret: 'gh', url: 'https://api.github.com/x' }, { fetch })).approval_needed, true);
  setApproveRule('gh', 'off');
});

test('hush_ask asks too when its key says so', async () => {
  addSecret('anthropic', 'sk-ant-THIRDSECRET', { hosts: ['api.anthropic.com'], header: 'x-api-key', prefix: '', approve: 'write' });
  sent = 0;
  const r = parse(await callTool('hush_ask', { ai: 'claude', prompt: 'hi' }, { fetch }));
  assert.equal(r.approval_needed, true);
  assert.match(r.what, /api\.anthropic\.com/);
  assert.equal(sent, 0);
});

test('initialize records whether the app can ask; receipts log approvals', async () => {
  await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { capabilities: { elicitation: {} } } });
  assert.equal(session.elicitation, true);
  await handle({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { capabilities: {} } });
  assert.equal(session.elicitation, false);
  const rows = receipts({ range: 'all', limit: 500 }).recent;
  assert.ok(rows.some(x => x.tool === 'approval' && x.result === 'approved'));
  assert.ok(!JSON.stringify(rows).includes('SECRET'));
});

test('CLI: list works, approve refuses without a real terminal', () => {
  const bin = fileURLToPath(new URL('../bin/hushkey-mcp.js', import.meta.url));
  const code = terminalGate({ tool: 'hush_use', key: 'stripe', method: 'PUT', url: 'https://api.stripe.com/v1/y' }).code;
  const l = spawnSync(process.execPath, [bin, 'approve'], { env: process.env, encoding: 'utf8' });
  assert.match(l.stdout, new RegExp(code));
  const a = spawnSync(process.execPath, [bin, 'approve', code], { env: process.env, encoding: 'utf8', input: 'yes\n' });
  assert.match(a.stdout, /only works in a terminal/);
  assert.equal(a.status, 1);
  assert.ok(listPending().some(x => x.code === code));
  const d = spawnSync(process.execPath, [bin, 'deny', code], { env: process.env, encoding: 'utf8' });
  assert.match(d.stdout, /Refused/);
});

test('stdio server asks the app and waits for the answer', async () => {
  const { spawn } = await import('node:child_process');
  const bin = fileURLToPath(new URL('../bin/hushkey-mcp.js', import.meta.url));
  const p = spawn(process.execPath, [bin], { env: process.env });
  const lines = [];
  let buf = '';
  p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { lines.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } });
  const w = f => new Promise(res => { const t = setInterval(() => { const m = lines.find(f); if (m) { clearInterval(t); res(m); } }, 10); });
  const send = m => p.stdin.write(JSON.stringify(m) + '\n');
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: { elicitation: {} } } });
  await w(m => m.id === 1);
  send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'hush_use', arguments: { secret: 'stripe', method: 'DELETE', url: 'https://api.stripe.com/v1/z' } } });
  const q = await w(m => m.method === 'elicitation/create');
  assert.match(q.params.message, /DELETE https:\/\/api\.stripe\.com\/v1\/z/);
  send({ jsonrpc: '2.0', id: q.id, result: { action: 'decline' } });
  const r = await w(m => m.id === 2);
  assert.match(r.result.content[0].text, /declined/);
  p.kill();
});
