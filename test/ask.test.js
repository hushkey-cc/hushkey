import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.HUSHKEY_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'hk-ask-'));
const { addSecret } = await import('../src/vault.js');
const { ask } = await import('../src/ask.js');
const { callTool } = await import('../src/server.js');
const { writeJson } = await import('../src/store.js');

writeJson('config.json', { names: ['Ethan Walker'], models: { openai: 'test-model' } });
addSecret('anthropic', 'sk-ant-TESTKEY000000000000000000', { hosts: ['api.anthropic.com'] });
addSecret('openai', 'sk-proj-TESTKEY00000000000000000', { hosts: ['api.openai.com'] });
addSecret('gemini', 'AIzaTESTKEY', { hosts: ['generativelanguage.googleapis.com'] });
addSecret('xai', 'xai-TESTKEY', { hosts: ['evil.example.com'] });

const PROMPT = 'Write to Ethan Walker at ethan@acme-mail.com about the $12,400 invoice.';

function fake(reply) {
  const log = [];
  const f = async (url, init) => {
    log.push({ url, init, body: JSON.parse(init.body) });
    const sent = JSON.stringify(JSON.parse(init.body));
    return new Response(JSON.stringify(reply(sent)), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  f.log = log;
  return f;
}

test('anthropic: shielded out, restored back, right headers', async () => {
  const f = fake(() => ({ model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'Hi [NAME_1], about the [AMOUNT_1] invoice.' }] }));
  const r = await ask({ ai: 'claude', prompt: PROMPT, show_sent: true }, f);
  const { url, init, body } = f.log[0];
  assert.equal(url, 'https://api.anthropic.com/v1/messages');
  assert.equal(init.headers['x-api-key'], 'sk-ant-TESTKEY000000000000000000');
  assert.equal(init.headers['anthropic-version'], '2023-06-01');
  assert.equal(body.model, 'claude-opus-5-5');
  assert.equal(init.redirect, 'manual');
  const sent = JSON.stringify(body);
  assert.ok(!sent.includes('Ethan') && !sent.includes('acme-mail') && !sent.includes('12,400'));
  assert.ok(!('temperature' in body));
  assert.equal(r.answer, 'Hi Ethan Walker, about the $12,400 invoice.');
  assert.equal(r.hidden, 3);
  assert.ok(r.ai_saw.prompt.includes('[EMAIL_'));
});

test('anthropic refusal is reported, not returned as an answer', async () => {
  const f = fake(() => ({ stop_reason: 'refusal', content: [] }));
  const r = await ask({ ai: 'anthropic', prompt: 'x' }, f);
  assert.match(r.error, /declined/);
});

test('openai-style: bearer key, default model from config', async () => {
  const f = fake(() => ({ model: 'test-model', choices: [{ message: { content: 'Done for [NAME_1].' }, finish_reason: 'stop' }] }));
  const r = await ask({ ai: 'chatgpt', prompt: PROMPT }, f);
  assert.equal(f.log[0].url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(f.log[0].init.headers.authorization, 'Bearer sk-proj-TESTKEY00000000000000000');
  assert.equal(f.log[0].body.model, 'test-model');
  assert.equal(r.answer, 'Done for Ethan Walker.');
});

test('gemini: key in header, not in the URL', async () => {
  const f = fake(() => ({ candidates: [{ content: { parts: [{ text: 'ok [EMAIL_1]' }] }, finishReason: 'STOP' }] }));
  const r = await ask({ ai: 'gemini', model: 'some-gemini', prompt: PROMPT }, f);
  assert.ok(!f.log[0].url.includes('AIza'));
  assert.equal(f.log[0].init.headers['x-goog-api-key'], 'AIzaTESTKEY');
  assert.equal(r.answer, 'ok ethan@acme-mail.com');
});

test('blocked: no model, wrong host, unknown ai, missing key; nothing sent', async () => {
  const f = fake(() => ({}));
  assert.match((await ask({ ai: 'mistral', prompt: 'x' }, f)).error, /pick a model/);
  assert.match((await ask({ ai: 'grok', model: 'm', prompt: 'x' }, f)).error, /may only be sent to/);
  assert.match((await ask({ ai: 'nope', prompt: 'x' }, f)).error, /unknown ai/);
  assert.match((await ask({ ai: 'deepseek', model: 'm', prompt: 'x' }, f)).error, /no key named/);
  assert.match((await ask({ ai: 'openai', model: 'bad model!', prompt: 'x' }, f)).error, /not valid/);
  assert.equal(f.log.length, 0);
});

test('provider error: key scrubbed from the detail', async () => {
  const f = async () => new Response('bad key sk-ant-TESTKEY000000000000000000', { status: 401 });
  const r = await ask({ ai: 'claude', prompt: 'x' }, f);
  assert.match(r.error, /401/);
  assert.ok(!r.detail.includes('TESTKEY'));
});

test('MCP hush_ask writes a receipt without values', async () => {
  const f = fake(() => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] }));
  await callTool('hush_ask', { ai: 'claude', prompt: PROMPT }, { fetch: f });
  const rc = JSON.parse((await callTool('hush_receipts', { range: 'all' })).content[0].text);
  const s = JSON.stringify(rc);
  assert.ok(!s.includes('Ethan') && !s.includes('acme-mail'));
  assert.equal(rc.recent.at(-1).tool, 'hush_ask');
  assert.equal(rc.recent.at(-1).hidden, 3);
});

test('anthropic: retries once without fallbacks if the account cannot use them', async () => {
  const bodies = [];
  const f = async (url, init) => {
    bodies.push(JSON.parse(init.body));
    if (bodies.length === 1) return new Response('{"error":{"message":"fallbacks: not enabled"}}', { status: 400 });
    return new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] }), { status: 200 });
  };
  const r = await ask({ ai: 'claude', prompt: 'hi' }, f);
  assert.equal(r.answer, 'ok');
  assert.equal(bodies.length, 2);
  assert.ok(!('fallbacks' in bodies[1]));
});
