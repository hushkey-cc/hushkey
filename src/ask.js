// hush_ask: shield the prompt, ask the AI you chose with your own key, restore the answer.
// The key comes from the vault and is added here, on your computer.
import { shield, restore, loadConfig } from './shield.js';
import { resolveSecret, secretValues } from './vault.js';

const chat = (host, path) => ({ host, path, kind: 'chat' });
export const PROVIDERS = {
  anthropic: { host: 'api.anthropic.com', path: '/v1/messages', kind: 'anthropic', model: 'claude-opus-5-5' },
  openai: chat('api.openai.com', '/v1/chat/completions'),
  gemini: { host: 'generativelanguage.googleapis.com', kind: 'gemini' },
  openrouter: chat('openrouter.ai', '/api/v1/chat/completions'),
  xai: chat('api.x.ai', '/v1/chat/completions'),
  deepseek: chat('api.deepseek.com', '/chat/completions'),
  mistral: chat('api.mistral.ai', '/v1/chat/completions'),
};
const ALIAS = { claude: 'anthropic', chatgpt: 'openai', gpt: 'openai', grok: 'xai', google: 'gemini' };

const GUIDE = 'Some details were replaced with placeholders like [NAME_1] or [EMAIL_1]. Keep every placeholder exactly as written, including the brackets, wherever you refer to that detail. Do not guess what they stand for.';

function build(p, model, key, prompt, system, maxTokens) {
  const sys = system ? GUIDE + '\n\n' + system : GUIDE;
  if (p.kind === 'anthropic') {
    return {
      url: `https://${p.host}${p.path}`,
      headers: {
        'x-api-key': key, 'anthropic-version': '2023-06-01',
        'anthropic-beta': 'server-side-fallback-2026-07-01', 'content-type': 'application/json',
      },
      body: { model, max_tokens: maxTokens, system: sys, fallbacks: 'default', messages: [{ role: 'user', content: prompt }] },
    };
  }
  if (p.kind === 'gemini') {
    return {
      url: `https://${p.host}/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
      body: {
        systemInstruction: { parts: [{ text: sys }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { maxOutputTokens: maxTokens },
      },
    };
  }
  return {
    url: `https://${p.host}${p.path}`,
    headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
    body: { model, max_tokens: maxTokens, messages: [{ role: 'system', content: sys }, { role: 'user', content: prompt }] },
  };
}

function readAnswer(p, j) {
  if (p.kind === 'anthropic') {
    if (j.stop_reason === 'refusal') return { refused: true, text: '' };
    return { text: (j.content || []).filter(b => b.type === 'text').map(b => b.text).join(''), model: j.model, truncated: j.stop_reason === 'max_tokens' };
  }
  if (p.kind === 'gemini') {
    const c = (j.candidates || [])[0];
    return { text: (c?.content?.parts || []).map(x => x.text || '').join(''), truncated: c?.finishReason === 'MAX_TOKENS', refused: c?.finishReason === 'SAFETY' };
  }
  const c = (j.choices || [])[0];
  return { text: c?.message?.content || '', model: j.model, truncated: c?.finish_reason === 'length' };
}

// Which key and host a hush_ask call would use (for approvals).
export function askTarget(args) {
  const name = String(args.ai || '').toLowerCase().trim();
  const id = ALIAS[name] || name;
  const p = PROVIDERS[id];
  if (!p) return null;
  const cfg = loadConfig();
  return { id, host: p.host, key: String(args.key || cfg.keys[id] || id).toLowerCase() };
}

export async function ask(args, fetchImpl = fetch) {
  const name = String(args.ai || '').toLowerCase().trim();
  const id = ALIAS[name] || name;
  const p = PROVIDERS[id];
  if (!p) return { error: `unknown ai "${args.ai}". Use one of: ${Object.keys(PROVIDERS).join(', ')} (or claude, chatgpt, grok)` };
  const cfg = loadConfig();
  const model = String(args.model || cfg.models[id] || p.model || '');
  if (!model) return { error: `pick a model for ${id}: pass "model", or run: hushkey-mcp ai model ${id} MODEL_NAME` };
  if (!/^[A-Za-z0-9._:/-]{1,100}$/.test(model)) return { error: 'model name is not valid' };
  const keyName = String(args.key || cfg.keys[id] || id);
  const k = resolveSecret(keyName, p.host);
  if (k.error) return { error: k.error, host: p.host };

  const secrets = secretValues();
  const sp = shield(String(args.prompt ?? ''), { names: args.names, secrets });
  const ss = args.system ? shield(String(args.system), { names: args.names, secrets }) : null;
  const hidden = sp.hidden.length + (ss ? ss.hidden.length : 0);
  const types = { ...sp.counts };
  if (ss) for (const [t, n] of Object.entries(ss.counts)) types[t] = (types[t] || 0) + n;

  const maxTokens = Math.max(16, Math.min(32000, Number(args.max_tokens) || 4000));
  const req = build(p, model, k.value, sp.text, ss ? ss.text : '', maxTokens);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 180000);
  let res, raw;
  try {
    const send = () => fetchImpl(req.url, { method: 'POST', headers: req.headers, body: JSON.stringify(req.body), redirect: 'manual', signal: ctrl.signal });
    res = await send();
    raw = await res.text();
    // If this account cannot use refusal fallbacks, ask once more without them.
    if (p.kind === 'anthropic' && res.status === 400 && /fallback/i.test(raw)) {
      delete req.headers['anthropic-beta'];
      delete req.body.fallbacks;
      res = await send();
      raw = await res.text();
    }
  } catch (e) {
    return { error: 'request failed: ' + String(e.message || e).split(k.value).join('[KEY_HIDDEN]'), ai: id, host: p.host, hidden };
  } finally { clearTimeout(timer); }
  raw = raw.split(k.value).join('[KEY_HIDDEN]');
  if (!res.ok) return { error: `${id} returned ${res.status}`, detail: raw.slice(0, 800), ai: id, model, host: p.host, hidden };
  let j;
  try { j = JSON.parse(raw); } catch { return { error: 'the AI sent back something that is not JSON', ai: id, host: p.host, hidden }; }
  const a = readAnswer(p, j);
  if (a.refused) return { error: `${id} declined to answer`, ai: id, model, host: p.host, hidden };
  const back = restore(a.text);
  const out = { ai: id, model: a.model || model, answer: back.text, hidden, types, restored: back.restored };
  if (a.truncated) out.truncated = true;
  if (back.kept_hidden) out.kept_hidden = back.kept_hidden;
  if (args.show_sent) out.ai_saw = ss ? { system: ss.text, prompt: sp.text } : { prompt: sp.text };
  return out;
}
