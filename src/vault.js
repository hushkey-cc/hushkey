// Vault: API keys your agent can use but never read.
// Keys are added from your own terminal (hushkey-mcp vault add), never through
// the AI. Each key is locked to the hosts you allow, so it cannot be sent to
// any other server.
import { readEnc, writeEnc } from './store.js';

const FILE = 'vault.enc';
const NAME_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const HOST_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$|^localhost$/;
const MAX_BODY = 20000;

function load() { return readEnc(FILE, { secrets: {} }); }
function save(v) { writeEnc(FILE, v); }

export function addSecret(name, value, { hosts, header = 'Authorization', prefix = 'Bearer ', approve = 'off' } = {}) {
  name = String(name || '').toLowerCase();
  if (!NAME_RE.test(name)) throw new Error('name: use a-z, 0-9, - or _ (max 40)');
  if (typeof value !== 'string' || value.trim().length < 6) throw new Error('the key looks too short');
  hosts = (hosts || []).map(h => String(h).toLowerCase().trim()).filter(Boolean);
  if (!hosts.length) throw new Error('give at least one allowed host, e.g. --host api.stripe.com');
  for (const h of hosts) if (!HOST_RE.test(h)) throw new Error('not a host name: ' + h);
  if (!/^[A-Za-z0-9-]{1,64}$/.test(header)) throw new Error('bad header name');
  if (!['off', 'write', 'all'].includes(approve)) throw new Error('--approve must be off, write or all');
  const v = load();
  v.secrets[name] = { value: value.trim(), hosts, header, prefix, approve, added_utc: new Date().toISOString() };
  save(v);
  return { name, hosts, header, approve };
}

export function removeSecret(name) {
  const v = load();
  const had = !!v.secrets[name];
  delete v.secrets[name];
  save(v);
  return had;
}

// Names and rules only. Values never leave this file.
export function listSecrets() {
  return Object.entries(load().secrets).map(([name, s]) => ({
    name, hosts: s.hosts, header: s.header, approve: s.approve || 'off', added_utc: s.added_utc,
  }));
}

// Approval rule for a key: off, write or all. Unknown keys: off.
export function approveRule(name) {
  const s = load().secrets[String(name || '').toLowerCase()];
  return (s && s.approve) || 'off';
}

export function setApproveRule(name, rule) {
  if (!['off', 'write', 'all'].includes(rule)) throw new Error('rule must be off, write or all');
  const v = load();
  const s = v.secrets[String(name || '').toLowerCase()];
  if (!s) return false;
  s.approve = rule;
  save(v);
  return true;
}

export function secretValues() {
  return Object.values(load().secrets).map(s => s.value);
}

function scrub(str, value) {
  if (!str || !value) return str;
  return str.split(value).join('[KEY_HIDDEN]');
}

export async function useSecret({ secret, method = 'GET', url, headers = {}, body }, fetchImpl = fetch) {
  const s = load().secrets[String(secret || '').toLowerCase()];
  if (!s) return { blocked: true, reason: `no key named "${secret}" in the vault` };
  let u;
  try { u = new URL(url); } catch { return { blocked: true, reason: 'url is not valid' }; }
  const host = u.hostname.toLowerCase();
  const local = host === 'localhost' || host === '127.0.0.1';
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) {
    return { blocked: true, reason: 'only https is allowed' };
  }
  if (!s.hosts.includes(host)) {
    return { blocked: true, reason: `"${secret}" may only be sent to: ${s.hosts.join(', ')}` };
  }
  if (u.username || u.password) return { blocked: true, reason: 'no credentials in the url' };
  method = String(method).toUpperCase();
  if (!/^(GET|POST|PUT|PATCH|DELETE|HEAD)$/.test(method)) return { blocked: true, reason: 'method not allowed' };

  // The agent cannot set the auth header itself, and cannot smuggle the key.
  const h = {};
  for (const [k, val] of Object.entries(headers || {})) {
    if (k.toLowerCase() === s.header.toLowerCase()) continue;
    if (/^(host|cookie|proxy-authorization)$/i.test(k)) continue;
    h[k] = String(val);
  }
  h[s.header] = (s.prefix || '') + s.value;
  let payload;
  if (body !== undefined && body !== null && method !== 'GET' && method !== 'HEAD') {
    if (typeof body === 'string') payload = body;
    else {
      payload = JSON.stringify(body);
      if (!Object.keys(h).some(k => k.toLowerCase() === 'content-type')) h['Content-Type'] = 'application/json';
    }
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  let res;
  try {
    res = await fetchImpl(u.toString(), { method, headers: h, body: payload, redirect: 'manual', signal: ctrl.signal });
  } catch (e) {
    return { blocked: false, ok: false, error: 'request failed: ' + scrub(String(e.message || e), s.value) };
  } finally { clearTimeout(timer); }
  let text = method === 'HEAD' ? '' : await res.text();
  const truncated = text.length > MAX_BODY;
  if (truncated) text = text.slice(0, MAX_BODY);
  const outHeaders = {};
  for (const k of ['content-type', 'location', 'retry-after', 'request-id', 'x-request-id']) {
    const val = res.headers.get(k);
    if (val) outHeaders[k] = scrub(val, s.value);
  }
  return {
    blocked: false, ok: res.ok, status: res.status, headers: outHeaders,
    body: scrub(text, s.value), truncated, host,
  };
}

// For hush_ask: the key for a provider, only if its owner allowed that host.
export function resolveSecret(name, host) {
  const s = load().secrets[String(name || '').toLowerCase()];
  if (!s) return { error: `no key named "${name}" in the vault. Add it with: hushkey-mcp vault add ${name} --host ${host}` };
  if (!s.hosts.includes(host)) return { error: `"${name}" may only be sent to: ${s.hosts.join(', ')} (needs ${host})` };
  return { value: s.value };
}
