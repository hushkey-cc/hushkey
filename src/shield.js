// Shield: find private details in text and swap them for placeholders.
// The same value always gets the same placeholder, so answers stay readable.
// Keys and private keys are hidden for good: restore never puts them back.
import { readEnc, writeEnc, readJson } from './store.js';

const MAP_FILE = 'map.enc';
const NEVER_RESTORE = new Set(['KEY', 'PRIVATE_KEY']);

function luhn(d) {
  let s = 0, alt = false;
  for (let i = d.length - 1; i >= 0; i--) {
    let n = d.charCodeAt(i) - 48;
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    s += n; alt = !alt;
  }
  return s % 10 === 0;
}

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Order matters: earlier detectors win when two matches overlap.
const DETECTORS = [
  ['PRIVATE_KEY', /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g],
  ['PRIVATE_KEY', /\b0x[0-9a-fA-F]{64}\b/g],
  ['KEY', /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{10,}\b/g],
  ['KEY', /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/g],
  ['KEY', /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}\b/g],
  ['KEY', /\bAKIA[0-9A-Z]{16}\b/g],
  ['KEY', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['KEY', /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g],
  ['KEY', /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g],
  ['EMAIL', /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g],
  ['WALLET', /\b0x[0-9a-fA-F]{40}\b/g],
  ['WALLET', /\b(?:bc1|tb1)[02-9ac-hj-np-z]{25,62}\b/g],
  ['IBAN', /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g],
  ['CARD', /\b(?:\d[ -]?){12,18}\d\b/g, m => luhn(m.replace(/\D/g, ''))],
  ['PHONE', /(?:\+\d{1,3}[ .-]?)?(?:\(\d{2,4}\)[ .-]?)?\d{2,4}[ .-]\d{3,4}[ .-]?\d{3,4}\b/g,
    m => { const n = m.replace(/\D/g, '').length; return n >= 9 && n <= 15; }],
  ['IP', /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g],
  ['AMOUNT', /(?:[$€£¥]\s?\d[\d,]*(?:\.\d+)?(?:\s?[kKmM]\b)?)|(?:\b\d[\d,]*(?:\.\d+)?\s?(?:USD|USDC|USDT|EUR|GBP|IDR|ETH|BTC|SOL|dollars?)\b)/g],
];

export function loadConfig() {
  const c = readJson('config.json', {});
  return {
    names: Array.isArray(c.names) ? c.names : [],
    words: Array.isArray(c.words) ? c.words : [],
    hide: Object.assign({ AMOUNT: true, IP: true }, c.hide || {}),
    models: c.models && typeof c.models === 'object' ? c.models : {},
    keys: c.keys && typeof c.keys === 'object' ? c.keys : {},
  };
}

function loadMap() { return readEnc(MAP_FILE, { v: {}, p: {}, n: {} }); }

export function forgetMap() { writeEnc(MAP_FILE, { v: {}, p: {}, n: {} }); }

function findAll(text, { names, words, hide }, secrets) {
  const found = [];
  const add = (type, start, end, value) => found.push({ type, start, end, value });

  // Vault values first: if a stored key appears in text, it is always hidden.
  for (const val of secrets) {
    if (!val || val.length < 6) continue;
    let i = 0;
    while ((i = text.indexOf(val, i)) !== -1) { add('KEY', i, i + val.length, val); i += val.length; }
  }
  for (const [type, re, ok] of DETECTORS) {
    if (hide[type] === false) continue;
    for (const m of text.matchAll(re)) {
      if (ok && !ok(m[0])) continue;
      add(type, m.index, m.index + m[0].length, m[0]);
    }
  }
  // "Ethan Walker" also hides "Ethan" and "Walker" on their own.
  const parts = names.flatMap(n => String(n).split(/\s+/).filter(x => x.length >= 3));
  const lists = [['NAME', [...new Set([...names, ...parts])]], ['PRIVATE', words]];
  for (const [type, list] of lists) {
    // Longer entries first, so "Ethan Walker" wins over "Ethan".
    for (const w of [...list].filter(Boolean).sort((a, b) => b.length - a.length)) {
      const re = new RegExp('(?<![\\p{L}\\p{N}])' + esc(w) + '(?![\\p{L}\\p{N}])', 'giu');
      for (const m of text.matchAll(re)) add(type, m.index, m.index + m[0].length, m[0]);
    }
  }
  // Keep the earliest-listed, then longest, match where two overlap.
  found.forEach((f, i) => { f.rank = i; });
  found.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start) || a.rank - b.rank);
  const out = [];
  for (const f of found) {
    const last = out[out.length - 1];
    if (last && f.start < last.end) {
      const fLen = f.end - f.start, lLen = last.end - last.start;
      if (fLen > lLen && f.start === last.start) out[out.length - 1] = f;
      continue;
    }
    out.push(f);
  }
  return out;
}

// Returns { text, hidden: [{placeholder, type}], counts }
export function shield(text, opts = {}) {
  if (typeof text !== 'string') throw new Error('text must be a string');
  const cfg = loadConfig();
  if (opts.names) cfg.names = cfg.names.concat(opts.names);
  if (opts.words) cfg.words = cfg.words.concat(opts.words);
  const map = loadMap();
  const matches = findAll(text, cfg, opts.secrets || []);
  let out = '', pos = 0;
  const hidden = [], counts = {};
  for (const m of matches) {
    const key = m.type + '\u0000' + m.value;
    let ph = map.v[key];
    if (!ph) {
      map.n[m.type] = (map.n[m.type] || 0) + 1;
      ph = `[${m.type}_${map.n[m.type]}]`;
      map.v[key] = ph;
      // Keys are never stored for restore.
      if (!NEVER_RESTORE.has(m.type)) map.p[ph] = m.value;
    }
    out += text.slice(pos, m.start) + ph;
    pos = m.end;
    hidden.push({ placeholder: ph, type: m.type });
    counts[m.type] = (counts[m.type] || 0) + 1;
  }
  out += text.slice(pos);
  if (matches.length) writeEnc(MAP_FILE, map);
  return { text: out, hidden, counts };
}

// Put real values back. Keys stay hidden.
export function restore(text) {
  if (typeof text !== 'string') throw new Error('text must be a string');
  const map = loadMap();
  let restored = 0, kept = 0;
  const out = text.replace(/\[([A-Z_]+?)_(\d+)\]/g, (ph, type) => {
    if (Object.prototype.hasOwnProperty.call(map.p, ph)) { restored++; return map.p[ph]; }
    if (NEVER_RESTORE.has(type)) kept++;
    return ph;
  });
  return { text: out, restored, kept_hidden: kept };
}
