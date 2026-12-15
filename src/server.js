// Hushkey MCP server over stdio (JSON-RPC 2.0, one message per line).
// No dependencies, so there is less code to trust.
import readline from 'node:readline';
import { shield, restore } from './shield.js';
import { useSecret, secretValues, listSecrets } from './vault.js';
import { record, receipts } from './receipts.js';
import { ask, PROVIDERS } from './ask.js';

export const VERSION = '0.2.1';
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];

export const TOOLS = [
  {
    name: 'hush_ask',
    description: 'Ask another AI (Claude, ChatGPT, Gemini, Grok, DeepSeek, Mistral, or any model on OpenRouter) with private details hidden. Hushkey shields the prompt on this computer, sends it with the user\'s own key from the vault, and restores the real values in the answer. The other AI only sees placeholders.',
    inputSchema: {
      type: 'object',
      properties: {
        ai: { type: 'string', enum: [...Object.keys(PROVIDERS), 'claude', 'chatgpt', 'grok'], description: 'Which AI to ask.' },
        prompt: { type: 'string', description: 'The question or task.' },
        system: { type: 'string', description: 'Optional instructions for that AI.' },
        model: { type: 'string', description: 'Model name. Optional if a default is set for this AI.' },
        names: { type: 'array', items: { type: 'string' }, description: 'Extra names or words to hide for this call.' },
        max_tokens: { type: 'number', default: 4000 },
        show_sent: { type: 'boolean', default: false, description: 'Also return exactly what the other AI received.' },
      },
      required: ['ai', 'prompt'],
    },
  },
  {
    name: 'hush_shield',
    description: 'Hide private details in text before you send it to any AI, API or log. Emails, phones, cards, IBANs, wallets, IPs, amounts, API keys, private keys and the names in the Hushkey list become placeholders like [EMAIL_1]. The same value always gets the same placeholder. Use hush_restore on the answer to put the real values back.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'The text to shield.' },
        names: { type: 'array', items: { type: 'string' }, description: 'Extra names or words to hide for this call (people, companies, projects).' },
      },
      required: ['text'],
    },
  },
  {
    name: 'hush_restore',
    description: 'Swap Hushkey placeholders like [NAME_1] in any text back to the real values, on this computer. API keys and private keys are never restored.',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string', description: 'Text that contains placeholders.' } },
      required: ['text'],
    },
  },
  {
    name: 'hush_use',
    description: 'Call an HTTPS API with a key from the Hushkey vault, without seeing the key. You give the key name; Hushkey adds the key on this computer and only sends it to the hosts its owner allowed. The key is removed from the response.',
    inputSchema: {
      type: 'object',
      properties: {
        secret: { type: 'string', description: 'Name of the key in the vault, e.g. "stripe".' },
        method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'], default: 'GET' },
        url: { type: 'string', description: 'Full https URL.' },
        headers: { type: 'object', additionalProperties: { type: 'string' }, description: 'Extra headers. The auth header is set by Hushkey.' },
        body: { description: 'Request body: a JSON object or a string (e.g. form data).' },
      },
      required: ['secret', 'url'],
    },
  },
  {
    name: 'hush_receipts',
    description: 'Show the local record of what Hushkey did: calls, how many values were hidden, what was blocked. Counts and types only, never the values. Times in UTC.',
    inputSchema: {
      type: 'object',
      properties: {
        range: { type: 'string', enum: ['today', 'all'], default: 'today' },
        limit: { type: 'number', default: 50 },
      },
    },
  },
];

const text = (obj, isError = false) => ({
  content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }],
  isError,
});

export async function callTool(name, args = {}, deps = {}) {
  if (name === 'hush_shield') {
    const r = shield(String(args.text ?? ''), { names: args.names, secrets: secretValues() });
    record({ tool: name, hidden: r.hidden.length, types: r.counts });
    return text({ text: r.text, hidden: r.hidden.length, types: r.counts });
  }
  if (name === 'hush_restore') {
    const r = restore(String(args.text ?? ''));
    record({ tool: name, restored: r.restored, kept_hidden: r.kept_hidden });
    return text(r);
  }
  if (name === 'hush_use') {
    const r = await useSecret(args, deps.fetch);
    if (r.blocked && /no key named/.test(r.reason)) {
      r.keys_available = listSecrets().map(s => s.name);
    }
    record({ tool: name, secret: String(args.secret || ''), host: r.host, status: r.status, blocked: !!r.blocked, reason: r.blocked ? r.reason : undefined });
    return text(r, !!r.blocked || r.ok === false);
  }
  if (name === 'hush_ask') {
    const r = await ask(args, deps.fetch);
    record({ tool: name, ai: r.ai || String(args.ai || ''), model: r.model, host: r.host || (PROVIDERS[r.ai] || {}).host, hidden: r.hidden || 0, types: r.types, blocked: !!r.error, reason: r.error });
    return text(r, !!r.error);
  }
  if (name === 'hush_receipts') return text(receipts(args));
  return text(`unknown tool: ${name}`, true);
}

export async function handle(msg, deps) {
  const { id, method, params } = msg;
  const reply = result => ({ jsonrpc: '2.0', id, result });
  const fail = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (method === 'initialize') {
    const asked = params && params.protocolVersion;
    return reply({
      protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
      capabilities: { tools: {} },
      serverInfo: { name: 'hushkey', version: VERSION },
      instructions: 'Use hush_shield on any text with private details before sending it to another AI or service, and hush_restore on the reply. Use hush_ask to ask another AI with details hidden. Use hush_use to call APIs with vault keys; never ask the user to paste keys.',
    });
  }
  if (id === undefined || id === null) return null; // notification
  if (method === 'ping') return reply({});
  if (method === 'tools/list') return reply({ tools: TOOLS });
  if (method === 'tools/call') {
    try {
      return reply(await callTool(params?.name, params?.arguments || {}, deps));
    } catch (e) {
      return reply(text('error: ' + (e.message || String(e)), true));
    }
  }
  return fail(-32601, 'method not found: ' + method);
}

export function serve() {
  const rl = readline.createInterface({ input: process.stdin });
  const send = m => process.stdout.write(JSON.stringify(m) + '\n');
  rl.on('line', async line => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); }
    const out = await handle(msg);
    if (out) send(out);
  });
}
