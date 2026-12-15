// Approve-to-send: a key can require your OK before Hushkey sends with it.
//   off    never ask (default, same as before)
//   write  ask for POST, PUT, PATCH and DELETE
//   all    ask for every call
// Two ways to say OK:
//   1. In the app, if it supports MCP elicitation: an Allow / Decline prompt
//      that the user answers. The agent cannot answer it.
//   2. Otherwise, in your own terminal: hushkey-mcp approve CODE. It only works
//      in a terminal you type in, and only for that exact request, once,
//      within 10 minutes.
import crypto from 'node:crypto';
import { readJson, writeJson } from './store.js';
import { record } from './receipts.js';

export const RULES = ['off', 'write', 'all'];
const FILE = 'approvals.json';
const TTL_MS = 10 * 60 * 1000;
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function needsApproval(rule, method) {
  if (rule === 'all') return true;
  if (rule === 'write') return !/^(GET|HEAD)$/i.test(String(method || 'GET'));
  return false;
}

const sha = s => crypto.createHash('sha256').update(s).digest('hex');
export function fingerprint({ tool, key, method, url, body }) {
  const b = body === undefined || body === null ? '' : typeof body === 'string' ? body : JSON.stringify(body);
  return sha([tool, key, String(method).toUpperCase(), url, sha(b)].join('\n'));
}

function load(now) {
  const all = readJson(FILE, { items: [] });
  all.items = (all.items || []).filter(x => x.expires > now && !x.used);
  return all;
}
const save = all => writeJson(FILE, all);
function newCode(taken) {
  for (;;) {
    let c = '';
    for (const b of crypto.randomBytes(6)) c += ABC[b % ABC.length];
    if (!taken.has(c)) return c;
  }
}

// What the user sees. No key values, ever.
export function describe(req) {
  const size = req.body === undefined || req.body === null ? 0 : (typeof req.body === 'string' ? req.body : JSON.stringify(req.body)).length;
  if (req.tool === 'hush_ask') return `hush_ask: send a shielded prompt to ${req.host} with key "${req.key}" (${size} characters)`;
  return `hush_use: ${String(req.method).toUpperCase()} ${req.url} with key "${req.key}"${size ? ` (body ${size} characters)` : ''}`;
}

// Terminal path: use an approval if there is one, or open a request.
export function terminalGate(req, now = Date.now()) {
  const fp = fingerprint(req);
  const all = load(now);
  const ok = all.items.find(x => x.fp === fp && x.status === 'approved');
  if (ok) { ok.used = true; save(all); return { ok: true, via: 'terminal', code: ok.code }; }
  let p = all.items.find(x => x.fp === fp && x.status === 'pending');
  if (!p) {
    p = { code: newCode(new Set(all.items.map(x => x.code))), fp, status: 'pending', what: describe(req), created_utc: new Date(now).toISOString(), expires: now + TTL_MS };
    all.items.push(p); save(all);
  }
  return {
    blocked: true, approval_needed: true, code: p.code, what: p.what,
    reason: `Key "${req.key}" needs the owner's OK before it is used.`,
    tell_the_user: `Please run this in your own terminal, check the details, and type yes: hushkey-mcp approve ${p.code}. Then I will send the same request again. It expires in 10 minutes.`,
  };
}

export function listPending(now = Date.now()) {
  return load(now).items.filter(x => x.status === 'pending').map(({ code, what, created_utc, expires }) => ({ code, what, created_utc, expires_utc: new Date(expires).toISOString() }));
}

export function decide(code, allow, now = Date.now()) {
  const all = load(now);
  const p = all.items.find(x => x.code === String(code || '').toUpperCase().trim() && x.status === 'pending');
  if (!p) return null;
  if (allow) { p.status = 'approved'; p.expires = now + TTL_MS; }
  else p.used = true;
  save(all);
  record({ tool: 'approval', result: allow ? 'approved' : 'denied', via: 'terminal' });
  return { code: p.code, what: p.what, status: allow ? 'approved' : 'denied' };
}

// Full gate. deps.elicit(message) resolves to true / false, or throws if the
// app cannot ask; then the terminal path is used.
export async function gate(req, rule, deps = {}) {
  if (!needsApproval(rule, req.method)) return { ok: true };
  if (typeof deps.elicit === 'function') {
    try {
      const yes = await deps.elicit(`Hushkey wants to send:\n${describe(req)}\n\nAllow this one call?`);
      record({ tool: 'approval', result: yes ? 'approved' : 'denied', via: 'app' });
      return yes ? { ok: true, via: 'app' } : { blocked: true, reason: 'The owner declined this call.' };
    } catch { /* fall through to the terminal */ }
  }
  return terminalGate(req);
}
