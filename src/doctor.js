// hushkey-mcp doctor: checks that Hushkey is ready on this computer.
// Read only, with one exception: the shield self test puts map.enc back
// exactly as it was. Key values are never read out or printed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { home } from './store.js';
import { listSecrets } from './vault.js';
import { shield, restore } from './shield.js';
import { handle, VERSION } from './server.js';
import { PROVIDERS } from './ask.js';

const OK = 'ok', WARN = 'warn', FAIL = 'fail';

// Where each app keeps its MCP config. Project files are looked up in cwd.
export function configPaths({ platform = process.platform, homedir = os.homedir(), env = process.env, cwd = process.cwd() } = {}) {
  const j = (...p) => path.join(...p);
  const appData = env.APPDATA || j(homedir, 'AppData', 'Roaming');
  const desktop = platform === 'win32' ? j(appData, 'Claude', 'claude_desktop_config.json')
    : platform === 'darwin' ? j(homedir, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
    : j(homedir, '.config', 'Claude', 'claude_desktop_config.json');
  return [
    { app: 'Claude Desktop', file: desktop, key: 'mcpServers' },
    { app: 'Claude Code (project)', file: j(cwd, '.mcp.json'), key: 'mcpServers' },
    { app: 'Claude Code (user)', file: j(homedir, '.claude.json'), key: 'mcpServers' },
    { app: 'Cursor', file: j(homedir, '.cursor', 'mcp.json'), key: 'mcpServers' },
    { app: 'Cursor (project)', file: j(cwd, '.cursor', 'mcp.json'), key: 'mcpServers' },
    { app: 'VS Code (project)', file: j(cwd, '.vscode', 'mcp.json'), key: 'servers' },
    { app: 'Windsurf', file: j(homedir, '.codeium', 'windsurf', 'mcp_config.json'), key: 'mcpServers' },
  ];
}

// JSON with // and /* */ comments and trailing commas (VS Code allows them).
function parseLoose(txt) {
  try { return JSON.parse(txt); } catch {}
  let out = '', inStr = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i], n = txt[i + 1];
    if (inStr) { out += c; if (c === '\\') { out += n ?? ''; i++; } else if (c === '"') inStr = false; continue; }
    if (c === '"') { inStr = true; out += c; continue; }
    if (c === '/' && n === '/') { while (i < txt.length && txt[i] !== '\n') i++; out += '\n'; continue; }
    if (c === '/' && n === '*') { i += 2; while (i < txt.length && !(txt[i] === '*' && txt[i + 1] === '/')) i++; i++; continue; }
    out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

function findEntry(servers) {
  if (!servers || typeof servers !== 'object') return null;
  for (const [name, s] of Object.entries(servers)) {
    const all = [name, s && s.command, ...((s && s.args) || [])].map(x => String(x || '').toLowerCase());
    if (all.some(x => x.includes('hushkey'))) return { name, s: s || {} };
  }
  return null;
}

export function checkApps(opts = {}) {
  const platform = opts.platform || process.platform;
  const tilde = p => { const h = opts.homedir || os.homedir(); return p.startsWith(h) ? '~' + p.slice(h.length) : p; };
  const found = [];
  for (const c of configPaths(opts)) {
    if (!fs.existsSync(c.file)) continue;
    let j;
    try { j = parseLoose(fs.readFileSync(c.file, 'utf8')); }
    catch { found.push({ status: FAIL, app: c.app, msg: `${tilde(c.file)} is not valid JSON, so the app cannot read it`, fix: 'Open the file and look for a missing comma or bracket, or copy a fresh block from hushkey.cc/setup' }); continue; }
    let e = findEntry(j && j[c.key]);
    // ~/.claude.json keeps project servers under projects[path].mcpServers
    if (!e && j && j.projects) for (const p of Object.values(j.projects)) { e = findEntry(p && p.mcpServers); if (e) break; }
    if (!e) {
      const other = c.key === 'servers' && j && j.mcpServers && findEntry(j.mcpServers);
      if (other) found.push({ status: FAIL, app: c.app, msg: `${tilde(c.file)} uses "mcpServers", VS Code needs "servers"`, fix: 'Rename "mcpServers" to "servers" in that file' });
      continue;
    }
    const cmd = String(e.s.command || '');
    if (!cmd) { found.push({ status: FAIL, app: c.app, msg: `${tilde(c.file)}: "${e.name}" has no "command"`, fix: 'Copy a fresh block from hushkey.cc/setup' }); continue; }
    if (platform === 'win32' && /^npx(\.cmd)?$/i.test(cmd)) {
      found.push({ status: WARN, app: c.app, msg: `added in ${tilde(c.file)}, with "npx" as the command`, fix: 'If the app cannot start it on Windows, use "command": "cmd" and put "/c", "npx" first in "args" (hushkey.cc/setup)' });
      continue;
    }
    found.push({ status: OK, app: c.app, msg: `added in ${tilde(c.file)}` });
  }
  if (!found.length) found.push({ status: WARN, app: 'Apps', msg: 'Hushkey is not in any app config this check knows about', fix: 'Pick your app on hushkey.cc/setup and paste the block. Other apps keep config elsewhere, so this can be fine.' });
  return found;
}

function snapshot(file) { return fs.existsSync(file) ? fs.readFileSync(file) : null; }
function putBack(file, data) { if (data) fs.writeFileSync(file, data, { mode: 0o600 }); else fs.rmSync(file, { force: true }); }

export async function doctor(opts = {}) {
  const r = [];
  const add = (status, area, msg, fix) => r.push({ status, area, msg, ...(fix ? { fix } : {}) });
  const platform = opts.platform || process.platform;

  // 1. Node.js
  const major = Number(String(opts.nodeVersion || process.versions.node).split('.')[0]);
  if (major >= 18 && typeof fetch === 'function') add(OK, 'Node.js', `version ${opts.nodeVersion || process.versions.node}`);
  else add(FAIL, 'Node.js', `version ${opts.nodeVersion || process.versions.node} is too old`, 'Install Node.js 18 or newer from nodejs.org');

  // 2. Data folder
  const dir = home();
  let dirOk = false;
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const t = path.join(dir, '.doctor.' + process.pid);
    fs.writeFileSync(t, 'x'); fs.rmSync(t);
    dirOk = true;
    add(OK, 'Data folder', `${dir} can be written`);
  } catch (e) { add(FAIL, 'Data folder', `${dir} cannot be written (${e.code || e.message})`, 'Check the folder permissions, or set HUSHKEY_HOME to a folder you own'); }
  if (dirOk && platform !== 'win32') {
    const mk = path.join(dir, 'master.key');
    const loose = [];
    if ((fs.statSync(dir).mode & 0o077) !== 0) loose.push(`chmod 700 "${dir}"`);
    if (fs.existsSync(mk) && (fs.statSync(mk).mode & 0o077) !== 0) loose.push(`chmod 600 "${mk}"`);
    if (loose.length) add(WARN, 'Data folder', 'other users on this computer may be able to read it', 'Run: ' + loose.join(' && '));
  }

  // 3. Vault
  let secrets = [];
  if (dirOk) {
    try {
      secrets = listSecrets();
      add(OK, 'Vault', secrets.length ? `opens, ${secrets.length} key${secrets.length === 1 ? '' : 's'} (names only: ${secrets.map(s => s.name).join(', ')})` : 'opens, no keys yet');
    } catch (e) { add(FAIL, 'Vault', 'vault.enc cannot be opened. master.key may have changed or a file is damaged', 'Restore both files from the same backup, or move vault.enc away and add your keys again'); }
  }

  // 4. Shield self test (map.enc is put back as it was)
  if (dirOk) {
    const mapFile = path.join(dir, 'map.enc');
    const before = snapshot(mapFile);
    try {
      const sample = 'Mail ethan@example.com about $500 for Doctortest Person';
      const s = shield(sample, { names: ['Doctortest Person'] });
      const back = restore(s.text).text;
      const leaked = /example\.com|\$500|Doctortest/.test(s.text);
      if (!leaked && back === sample) add(OK, 'Shield', `hides and restores (${s.hidden.length} test values)`);
      else add(FAIL, 'Shield', leaked ? 'a test value was not hidden' : 'restore did not give the same text back', 'Please report this on GitHub (no private data needed)');
    } catch (e) { add(FAIL, 'Shield', 'self test failed: ' + e.message, 'Run "hushkey-mcp forget" to reset placeholders, then try again'); }
    finally { try { putBack(mapFile, before); } catch {} }
  }

  // 5. MCP server answers
  try {
    const init = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
    const list = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const names = (list?.result?.tools || []).map(t => t.name);
    if (init?.result?.serverInfo?.name === 'hushkey' && names.length) add(OK, 'MCP server', `answers, ${names.length} tools: ${names.join(', ')}`);
    else add(FAIL, 'MCP server', 'did not answer as expected', 'Reinstall: npx -y github:hushkey-cc/hushkey --version');
  } catch (e) { add(FAIL, 'MCP server', 'error: ' + e.message, 'Reinstall: npx -y github:hushkey-cc/hushkey --version'); }

  // 6. Keys for hush_ask (names and hosts only)
  if (dirOk) {
    const byName = Object.fromEntries(secrets.map(s => [s.name, s]));
    const ready = [], wrongHost = [];
    for (const [id, p] of Object.entries(PROVIDERS)) {
      const s = byName[id];
      if (!s) continue;
      if (s.hosts.includes(p.host)) ready.push(id); else wrongHost.push(`${id} (needs ${p.host})`);
    }
    if (ready.length) add(OK, 'hush_ask', 'ready for: ' + ready.join(', '));
    else add(WARN, 'hush_ask', 'no AI key yet. Other tools work without one', 'To ask another AI, add your own key, e.g.: hushkey-mcp vault add anthropic --host api.anthropic.com');
    for (const w of wrongHost) add(WARN, 'hush_ask', `key "${w.split(' ')[0]}" is not allowed to go to its AI`, `Add it again with the right host: ${w}`);
    if (secrets.length) {
      const asking = secrets.filter(s => s.approve && s.approve !== 'off');
      if (asking.length === secrets.length) add(OK, 'Approval', `every key asks before sending (${asking.map(s => s.name + ': ' + s.approve).join(', ')})`);
      else add(WARN, 'Approval', `${secrets.length - asking.length} of ${secrets.length} keys send without asking you`, 'To be asked before writes: hushkey-mcp vault approve NAME write');
    }
  }

  // 7. App configs
  for (const a of checkApps(opts)) add(a.status, a.app, a.msg, a.fix);

  const fails = r.filter(x => x.status === FAIL).length, warns = r.filter(x => x.status === WARN).length;
  return { version: VERSION, time_utc: new Date().toISOString(), ok: fails === 0, fails, warns, checks: r };
}

export function formatDoctor(d) {
  const mark = { ok: '[ok]  ', warn: '[!]   ', fail: '[fix] ' };
  const lines = [`Hushkey ${d.version} doctor · ${d.time_utc.slice(0, 16).replace('T', ' ')} UTC`, ''];
  for (const c of d.checks) {
    lines.push(mark[c.status] + c.area + ': ' + c.msg);
    if (c.fix) lines.push('      -> ' + c.fix);
  }
  lines.push('');
  lines.push(d.fails ? `${d.fails} thing${d.fails === 1 ? '' : 's'} to fix.` : d.warns ? `Ready. ${d.warns} note${d.warns === 1 ? '' : 's'} above.` : 'All good. Hushkey is ready.');
  return lines.join('\n');
}
