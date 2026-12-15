#!/usr/bin/env node
import readline from 'node:readline';
import { serve, VERSION } from '../src/server.js';
import { addSecret, removeSecret, listSecrets, setApproveRule } from '../src/vault.js';
import { listPending, decide } from '../src/approve.js';
import { shield, restore, forgetMap, loadConfig } from '../src/shield.js';
import { receipts } from '../src/receipts.js';
import { PROVIDERS } from '../src/ask.js';
import { readJson, writeJson, home } from '../src/store.js';
import { doctor, formatDoctor } from '../src/doctor.js';

const argv = process.argv.slice(2);
const [cmd, sub, ...rest] = argv;

function flags(list) {
  const out = { _: [] };
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.startsWith('--')) {
      const k = a.slice(2), v = list[i + 1];
      (out[k] = out[k] || []).push(v); i++;
    } else out._.push(a);
  }
  return out;
}

function askHidden(q) {
  return new Promise(resolve => {
    if (!process.stdin.isTTY) {
      let d = ''; process.stdin.on('data', c => d += c).on('end', () => resolve(d.trim()));
      return;
    }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = s => { if (s.includes(q)) process.stdout.write(q); };
    rl.question(q, a => { rl.close(); process.stdout.write('\n'); resolve(a.trim()); });
  });
}

function askLine(q) {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(q, a => { rl.close(); resolve(a.trim()); });
  });
}

const HELP = `Hushkey ${VERSION}: privacy shield and key vault for AI agents

  hushkey-mcp                         start the MCP server (your agent runs this)
  hushkey-mcp vault add NAME --host HOST [--host HOST2] [--header H] [--prefix P]
                                      add a key; you type it, it is not shown
                     [--approve off|write|all]  ask you before sending (default off)
  hushkey-mcp vault approve NAME off|write|all
  hushkey-mcp vault list              key names and allowed hosts (never values)
  hushkey-mcp vault remove NAME
  hushkey-mcp names add "Ethan Walker"  always hide this name
  hushkey-mcp names list | names remove "Ethan Walker"
  hushkey-mcp ai list                 AIs hush_ask can use, their host and model
  hushkey-mcp ai model AI MODEL       default model for an AI (e.g. ai model openai MODEL)
  hushkey-mcp try "some text"         see what the AI would see
  hushkey-mcp receipts [all]          what Hushkey did (UTC)
  hushkey-mcp forget                  clear all placeholders
  hushkey-mcp approve [CODE]          list requests waiting for your OK, or allow one
  hushkey-mcp deny CODE               refuse a waiting request
  hushkey-mcp doctor [--json]         check that Hushkey is ready on this computer
  hushkey-mcp where                   show the data folder

Data folder: ${home()}`;

async function main() {
  if (!cmd || cmd === 'serve') return serve();
  if (cmd === '--version' || cmd === '-v') return console.log(VERSION);
  if (cmd === 'help' || cmd === '--help' || cmd === '-h') return console.log(HELP);
  if (cmd === 'where') return console.log(home());
  if (cmd === 'approve' || cmd === 'deny') {
    if (!sub) {
      const l = listPending();
      if (!l.length) return console.log('Nothing is waiting for approval.');
      for (const x of l) console.log(`${x.code}  ${x.what}  (expires ${x.expires_utc.slice(11, 16)} UTC)`);
      return console.log(`\nTo allow one: hushkey-mcp approve CODE    To refuse: hushkey-mcp deny CODE`);
    }
    const x = listPending().find(p => p.code === sub.toUpperCase());
    if (!x) { process.exitCode = 1; return console.log(`No request "${sub}" is waiting. It may have expired.`); }
    if (cmd === 'deny') { decide(sub, false); return console.log(`Refused ${x.code}.`); }
    // Only a person typing in a real terminal can approve.
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      process.exitCode = 1;
      return console.log('approve only works in a terminal you type in yourself.');
    }
    console.log(`Request ${x.code}:\n  ${x.what}\n`);
    const yes = await askLine('Type yes to allow this one call: ');
    if (yes.toLowerCase() !== 'yes') { decide(sub, false); return console.log('Not allowed. The request was refused.'); }
    decide(sub, true);
    return console.log('Allowed once. Your agent can send the same request now (within 10 minutes).');
  }
  if (cmd === 'doctor') {
    const d = await doctor();
    console.log(sub === '--json' ? JSON.stringify(d, null, 2) : formatDoctor(d));
    if (!d.ok) process.exitCode = 1;
    return;
  }

  if (cmd === 'vault') {
    if (sub === 'add') {
      const f = flags(rest);
      const name = f._[0];
      if (!name) throw new Error('usage: hushkey-mcp vault add NAME --host api.example.com');
      const value = await askHidden(`Paste the key for "${name}" (hidden), then press Enter: `);
      const r = addSecret(name, value, {
        hosts: f.host, header: f.header?.[0] || undefined,
        prefix: f.prefix ? f.prefix[0] : undefined,
        approve: f.approve ? f.approve[0] : undefined,
      });
      return console.log(`Saved "${r.name}". It can only be sent to: ${r.hosts.join(', ')} (header ${r.header}). Approval: ${r.approve}.`);
    }
    if (sub === 'list') {
      const l = listSecrets();
      if (!l.length) return console.log('The vault is empty.');
      for (const s of l) console.log(`${s.name}  ->  ${s.hosts.join(', ')}  approval: ${s.approve}  (added ${s.added_utc})`);
      return;
    }
    if (sub === 'approve') {
      const [name, rule] = rest;
      if (!name || !['off', 'write', 'all'].includes(rule)) throw new Error('usage: hushkey-mcp vault approve NAME off|write|all');
      if (!setApproveRule(name, rule)) return console.log(`No key named "${name}".`);
      const what = { off: 'never asks', write: 'asks before POST, PUT, PATCH and DELETE', all: 'asks before every call' }[rule];
      return console.log(`"${name}" now ${what}.`);
    }
    if (sub === 'remove') {
      return console.log(removeSecret(rest[0]) ? `Removed "${rest[0]}".` : `No key named "${rest[0]}".`);
    }
  }

  if (cmd === 'names') {
    const c = readJson('config.json', {});
    c.names = Array.isArray(c.names) ? c.names : [];
    const n = rest.join(' ').trim();
    if (sub === 'add' && n) { if (!c.names.includes(n)) c.names.push(n); writeJson('config.json', c); return console.log(`Will always hide "${n}".`); }
    if (sub === 'remove' && n) { c.names = c.names.filter(x => x !== n); writeJson('config.json', c); return console.log(`Removed "${n}".`); }
    if (sub === 'list') return console.log(loadConfig().names.join('\n') || 'No names yet.');
  }

  if (cmd === 'ai') {
    const c = readJson('config.json', {});
    c.models = c.models || {};
    if (sub === 'model' && rest[0] && rest[1]) {
      if (!PROVIDERS[rest[0]]) throw new Error('unknown AI. Try: ' + Object.keys(PROVIDERS).join(', '));
      c.models[rest[0]] = rest[1]; writeJson('config.json', c);
      return console.log(`hush_ask will use ${rest[1]} for ${rest[0]}.`);
    }
    if (sub === 'list') {
      for (const [id, p] of Object.entries(PROVIDERS)) {
        const m = c.models[id] || p.model || '(set with: ai model ' + id + ' MODEL)';
        console.log(`${id.padEnd(11)} key "${id}" -> ${p.host.padEnd(34)} model ${m}`);
      }
      return;
    }
  }

  if (cmd === 'try') {
    const t = [sub, ...rest].filter(Boolean).join(' ');
    const r = shield(t);
    console.log('AI sees:   ' + r.text);
    console.log('Restored:  ' + restore(r.text).text);
    return;
  }
  if (cmd === 'receipts') return console.log(JSON.stringify(receipts({ range: sub === 'all' ? 'all' : 'today' }), null, 2));
  if (cmd === 'forget') { forgetMap(); return console.log('All placeholders cleared.'); }

  console.log(HELP);
  process.exitCode = 1;
}

main().catch(e => { console.error('Error: ' + e.message); process.exitCode = 1; });
