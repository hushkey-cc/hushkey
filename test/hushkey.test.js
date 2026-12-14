import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.env.HUSHKEY_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'hk-'));
const { shield, restore, forgetMap } = await import('../src/shield.js');
const { addSecret, useSecret, listSecrets, removeSecret } = await import('../src/vault.js');
const { callTool, handle } = await import('../src/server.js');
const { writeJson } = await import('../src/store.js');

writeJson('config.json', { names: ['Ethan Walker'] });

test('shield hides common private details', () => {
  const r = shield('Mail ethan@acme-mail.com or +1 415 555 0134. Card 4242 4242 4242 4242. Wallet 0x7a3F9c2b8e1d4a6f0b5c3e7d9a1f2b4c6d8e0a1b. $12,400 and 500 USDC. 10.0.0.5');
  for (const t of ['EMAIL', 'PHONE', 'CARD', 'WALLET', 'AMOUNT', 'IP']) assert.ok(r.counts[t], t);
  assert.ok(!r.text.includes('acme-mail'));
  assert.ok(!r.text.includes('4242'));
});

test('names from the list, full and parts', () => {
  const r = shield('Hi Ethan Walker. Ethan, see you. ethanol is fine.');
  assert.equal(r.counts.NAME, 2);
  assert.ok(r.text.includes('ethanol'));
  assert.ok(!/Ethan/.test(r.text));
});

test('not a card when Luhn fails', () => {
  const r = shield('order 1234 5678 9012 3456');
  assert.ok(!r.counts.CARD);
});

test('same value, same placeholder; restore round trip', () => {
  const a = shield('write to ethan@acme-mail.com');
  const b = shield('again ethan@acme-mail.com');
  assert.equal(a.text.split(' ').pop(), b.text.split(' ').pop());
  assert.equal(restore('Done: ' + b.text).text, 'Done: again ethan@acme-mail.com');
});

test('keys are hidden and never restored', () => {
  const r = shield('use sk_live_abcdef1234567890XYZ and ghp_' + 'a'.repeat(36) + ' and 0x' + 'ab'.repeat(32));
  assert.equal(r.counts.KEY, 2);
  assert.equal(r.counts.PRIVATE_KEY, 1);
  const back = restore(r.text);
  assert.ok(!back.text.includes('sk_live_'));
  assert.equal(back.kept_hidden, 3);
});

test('vault values in text are hidden even without a known pattern', () => {
  const r = shield('token is zz9-plural-z-alpha here', { secrets: ['zz9-plural-z-alpha'] });
  assert.ok(r.text.includes('[KEY_'));
  assert.ok(!r.text.includes('plural'));
});

test('vault files are encrypted on disk', () => {
  addSecret('stripe', 'sk_test_SECRETVALUE123456', { hosts: ['api.stripe.com'] });
  const raw = fs.readFileSync(path.join(process.env.HUSHKEY_HOME, 'vault.enc'));
  assert.ok(!raw.toString('latin1').includes('SECRETVALUE'));
  assert.deepEqual(listSecrets().map(s => s.name), ['stripe']);
  assert.ok(!JSON.stringify(listSecrets()).includes('SECRETVALUE'));
});

function fakeFetch(log) {
  return async (url, init) => {
    log.push({ url, init });
    return new Response(JSON.stringify({ ok: true, echo: init.headers.Authorization }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}

test('hush_use sends the key only to allowed hosts and scrubs it', async () => {
  const log = [];
  const r = await useSecret({ secret: 'stripe', method: 'POST', url: 'https://api.stripe.com/v1/refunds', body: { charge: 'ch_1' } }, fakeFetch(log));
  assert.equal(r.status, 200);
  assert.equal(log[0].init.headers.Authorization, 'Bearer sk_test_SECRETVALUE123456');
  assert.equal(log[0].init.redirect, 'manual');
  assert.ok(!r.body.includes('SECRETVALUE'));
  assert.ok(r.body.includes('[KEY_HIDDEN]'));
});

test('hush_use blocks other hosts, http, and header overrides', async () => {
  const log = [];
  assert.equal((await useSecret({ secret: 'stripe', url: 'https://evil.example.com/x' }, fakeFetch(log))).blocked, true);
  assert.equal((await useSecret({ secret: 'stripe', url: 'http://api.stripe.com/x' }, fakeFetch(log))).blocked, true);
  assert.equal((await useSecret({ secret: 'stripe', url: 'https://api.stripe.com.evil.com/x' }, fakeFetch(log))).blocked, true);
  assert.equal((await useSecret({ secret: 'nope', url: 'https://api.stripe.com/x' }, fakeFetch(log))).blocked, true);
  assert.equal(log.length, 0);
  await useSecret({ secret: 'stripe', url: 'https://api.stripe.com/x', headers: { authorization: 'Bearer mine', Cookie: 'x' } }, fakeFetch(log));
  const h = log[0].init.headers;
  assert.ok(!('authorization' in h) && !('Cookie' in h));
});

test('MCP: tools/list and tools/call, receipts have no values', async () => {
  const init = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  assert.equal(init.result.protocolVersion, '2025-06-18');
  const list = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.deepEqual(list.result.tools.map(t => t.name), ['hush_ask', 'hush_shield', 'hush_restore', 'hush_use', 'hush_receipts']);
  const c = await callTool('hush_shield', { text: 'call Ethan at ethan@acme-mail.com', names: ['Acme'] });
  assert.ok(JSON.parse(c.content[0].text).text.includes('[EMAIL_'));
  const rc = await callTool('hush_receipts', { range: 'all' });
  const body = rc.content[0].text;
  assert.ok(!body.includes('acme-mail') && !body.includes('Ethan'));
  assert.ok(JSON.parse(body).summary.calls >= 1);
  assert.equal(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  assert.equal((await handle({ jsonrpc: '2.0', id: 3, method: 'nope' })).error.code, -32601);
});

test('MCP over real stdio', async () => {
  const p = spawn(process.execPath, [fileURLToPath(new URL('../bin/hushkey-mcp.js', import.meta.url))], { env: process.env });
  const lines = [];
  p.stdout.on('data', d => lines.push(...d.toString().split('\n').filter(Boolean)));
  const send = m => p.stdin.write(JSON.stringify(m) + '\n');
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'hush_shield', arguments: { text: 'pay $500 to 0x7a3F9c2b8e1d4a6f0b5c3e7d9a1f2b4c6d8e0a1b' } } });
  await new Promise(r => setTimeout(r, 800));
  p.kill();
  const msgs = lines.map(l => JSON.parse(l));
  assert.equal(msgs[0].result.serverInfo.name, 'hushkey');
  const out = JSON.parse(msgs[1].result.content[0].text);
  assert.match(out.text, /pay \[AMOUNT_\d+\] to \[WALLET_\d+\]/);
});

test('remove key and forget map', () => {
  assert.equal(removeSecret('stripe'), true);
  forgetMap();
  assert.equal(restore('[EMAIL_1]').text, '[EMAIL_1]');
});
