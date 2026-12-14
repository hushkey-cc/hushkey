// Local storage for Hushkey. Everything lives in one folder on your computer:
//   ~/.hushkey  (or the folder in HUSHKEY_HOME)
// vault.enc and map.enc are encrypted with AES-256-GCM. The key for them is in
// master.key in the same folder, readable only by your user (mode 600).
// This protects the files if they are copied on their own (a backup, a sync
// folder, a screenshot of the folder). It does not protect against someone who
// can already read every file as you.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export function home() {
  return process.env.HUSHKEY_HOME || path.join(os.homedir(), '.hushkey');
}

function ensureDir() {
  const d = home();
  fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  return d;
}

function writeSecure(file, data) {
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, data, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function masterKey() {
  const f = path.join(ensureDir(), 'master.key');
  if (!fs.existsSync(f)) writeSecure(f, crypto.randomBytes(32).toString('base64'));
  const k = Buffer.from(fs.readFileSync(f, 'utf8').trim(), 'base64');
  if (k.length !== 32) throw new Error('master.key is damaged');
  return k;
}

export function readEnc(name, fallback) {
  const f = path.join(ensureDir(), name);
  if (!fs.existsSync(f)) return fallback;
  const raw = fs.readFileSync(f);
  const iv = raw.subarray(0, 12), tag = raw.subarray(12, 28), body = raw.subarray(28);
  const d = crypto.createDecipheriv('aes-256-gcm', masterKey(), iv);
  d.setAuthTag(tag);
  return JSON.parse(Buffer.concat([d.update(body), d.final()]).toString('utf8'));
}

export function writeEnc(name, obj) {
  const f = path.join(ensureDir(), name);
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', masterKey(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  writeSecure(f, Buffer.concat([iv, c.getAuthTag(), body]));
}

export function readJson(name, fallback) {
  const f = path.join(ensureDir(), name);
  if (!fs.existsSync(f)) return fallback;
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}

export function writeJson(name, obj) {
  writeSecure(path.join(ensureDir(), name), JSON.stringify(obj, null, 2) + '\n');
}

export function appendLine(name, obj) {
  const f = path.join(ensureDir(), name);
  fs.appendFileSync(f, JSON.stringify(obj) + '\n', { mode: 0o600 });
}

export function readLines(name) {
  const f = path.join(ensureDir(), name);
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => {
    try { return JSON.parse(l); } catch { return null; }
  }).filter(Boolean);
}
