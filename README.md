<p align="center">
  <img src="assets/banner.png" alt="Hushkey: use any AI, secrets stay home" width="100%">
</p>

<p align="center">
  <img src="assets/hush.png" width="88" alt="Hush, the Hushkey padlock"><br>
  <b>Hushkey</b>: the privacy shield and key vault for AI agents.<br>
  <a href="https://hushkey.cc">hushkey.cc</a> · <a href="https://x.com/hushkey_cc">@hushkey_cc</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-0.2.1%20early%20preview-5fe3a8?style=flat-square&labelColor=14161b" alt="version">
  <img src="https://img.shields.io/badge/protocol-MCP-5fe3a8?style=flat-square&labelColor=14161b" alt="MCP">
  <img src="https://img.shields.io/badge/dependencies-0-5fe3a8?style=flat-square&labelColor=14161b" alt="no dependencies">
  <img src="https://img.shields.io/badge/npm-not%20published%20yet-8b939e?style=flat-square&labelColor=14161b" alt="npm not published">
</p>

> [!NOTE]
> **0.2.1 is an early preview.** Five of the six tools work today: `hush_ask`, `hush_shield`, `hush_restore`, `hush_use`, `hush_receipts`. `hush_sign` is planned. Not on npm yet: install from GitHub (below).

## What it does

Hushkey is a small MCP server that runs **on your computer**, next to your AI agent (Claude Desktop, Claude Code, Cursor, Windsurf, or any MCP client).

### 🛡️ Shield: hide it before it leaves

```text
your agent has   →  Email Ethan Walker at ethan@acme-mail.com about the $12,400 invoice
the AI receives  →  Email [NAME_1] at [EMAIL_1] about the [AMOUNT_1] invoice
back at home     →  "Hi Ethan Walker, about the $12,400 invoice…"
```

Found automatically: emails, phone numbers, card numbers (Luhn checked), IBANs, wallet addresses (EVM, Bitcoin), IP addresses, amounts, API keys (Stripe, OpenAI, Anthropic, GitHub, AWS, Google, Slack, JWT), private keys.

Names: Hushkey hides the names **you add** (`names add "Ethan Walker"`, which also hides "Ethan" and "Walker"), plus any names the agent passes in. It does not guess names on its own yet.

The same value always gets the same placeholder. API keys and private keys are hidden for good: `hush_restore` never puts them back.

### 💬 Ask any AI, shielded

```text
agent calls   →  hush_ask(ai: "claude", "Reply to Ethan Walker about the $12,400 invoice")
Claude sees   →  "Reply to [NAME_1] about the [AMOUNT_1] invoice"
agent gets    →  "Hi Ethan Walker, about the $12,400 invoice…"
```

Works with Claude, ChatGPT, Gemini, Grok (xAI), DeepSeek, Mistral, and any model on OpenRouter. It uses **your own key** from the vault, sent only to that AI's official host. Add `show_sent: true` to see exactly what the other AI received.

| AI | Vault key name | Allowed host | Model |
|---|---|---|---|
| `anthropic` (or `claude`) | `anthropic` | `api.anthropic.com` | `claude-opus-5-5` by default |
| `openai` (or `chatgpt`) | `openai` | `api.openai.com` | you choose |
| `gemini` | `gemini` | `generativelanguage.googleapis.com` | you choose |
| `xai` (or `grok`) | `xai` | `api.x.ai` | you choose |
| `deepseek` | `deepseek` | `api.deepseek.com` | you choose |
| `mistral` | `mistral` | `api.mistral.ai` | you choose |
| `openrouter` | `openrouter` | `openrouter.ai` | you choose |

Set a default model once with `hushkey-mcp ai model openai MODEL_NAME`, or pass `model` in the call. Hushkey does not guess model names.

### 🔑 Vault: use a key without seeing it

You add a key from your own terminal. The AI never sees it, only its name.

```text
agent calls   →  hush_use(secret: "stripe", POST https://api.stripe.com/v1/refunds)
Hushkey       →  adds the key on your computer, checks the host is allowed, sends
agent gets    →  200 OK + the response, with the key scrubbed out
```

Each key is locked to the hosts you allow. A call to any other host is blocked before anything is sent. HTTPS only, no redirects followed, the agent cannot set the auth header itself.

### ✋ Approve-to-send

A key can ask for your OK before Hushkey sends with it. If an agent is tricked by a web page or a file into calling an API, the call waits for you.

```bash
npx -y github:hushkey-cc/hushkey vault approve stripe write
```

- `off`: never ask (default)
- `write`: ask before POST, PUT, PATCH and DELETE
- `all`: ask before every call

How you say OK:

1. **In the app**, if it supports MCP elicitation: an Allow / Decline prompt with the exact method, URL and key name. The agent cannot answer it for you.
2. **In your own terminal** otherwise: the agent tells you a code, you run `hushkey-mcp approve CODE`, check the details and type `yes`. It allows that exact request once, within 10 minutes. `hushkey-mcp approve` lists what is waiting, `deny CODE` refuses.

`approve` only works in a terminal you type in. An agent that can type into a real terminal as you could still get around it, so keep an eye on what it runs.

### 🧾 Receipts

`hush_receipts` shows what happened today: calls, how many values were hidden, what was blocked. Counts and types only, never the values. Times are UTC.

## Tools

| Tool | Status | What it does |
|---|---|---|
| `hush_ask` | ✅ 0.2.0 | Hide, ask the AI you chose with your own key, restore |
| `hush_shield` | ✅ 0.1.0 | Hide private details, return the shielded text |
| `hush_restore` | ✅ 0.1.0 | Put the real values back (never keys) |
| `hush_use` | ✅ 0.1.0 | Call an API with a vault key, without seeing it |
| `hush_receipts` | ✅ 0.1.0 | The local record, UTC |
| `hush_sign` | planned | Sign a wallet payment only within your limits |

## Install

You need [Node.js](https://nodejs.org) 18 or newer.

**1. Add Hushkey to your MCP client.** For Claude Desktop, open *Settings → Developer → Edit Config* and add:

```json
{
  "mcpServers": {
    "hushkey": {
      "command": "npx",
      "args": ["-y", "github:hushkey-cc/hushkey"]
    }
  }
}
```

Restart the app. You should see the five `hush_` tools.

On **Windows**, if the app cannot start `npx`, use this instead:

```json
{
  "mcpServers": {
    "hushkey": {
      "command": "cmd",
      "args": ["/c", "npx", "-y", "github:hushkey-cc/hushkey"]
    }
  }
}
```

For **Claude Code**, save the same JSON as `.mcp.json` in your project folder.

**2. Optional: add names and keys** in a terminal:

```bash
npx -y github:hushkey-cc/hushkey names add "Ethan Walker"
```

```bash
npx -y github:hushkey-cc/hushkey vault add stripe --host api.stripe.com
```

The second command asks you to paste the key. What you paste is not shown and is never sent to any AI.

To use `hush_ask` with Claude, add your Anthropic key the same way:

```bash
npx -y github:hushkey-cc/hushkey vault add anthropic --host api.anthropic.com
```

**3. Try it without an agent:**

```bash
npx -y github:hushkey-cc/hushkey try "Pay 500 USDC to 0x7a3F9c2b8e1d4a6f0b5c3e7d9a1f2b4c6d8e0a1b"
```

**4. Check that everything is ready:**

```bash
npx -y github:hushkey-cc/hushkey doctor
```

`doctor` checks Node.js, the data folder, the vault, a shield self test, the MCP server, your `hush_ask` keys and the config files of Claude Desktop, Claude Code, Cursor, VS Code and Windsurf. Each problem comes with the fix. It shows key names only, never values. Add `--json` for machine output.

Not sure what to paste where? [hushkey.cc/setup](https://hushkey.cc/setup) gives the right block for your app and computer.

## All commands

```text
hushkey-mcp                         start the MCP server (your agent runs this)
hushkey-mcp vault add NAME --host HOST [--host HOST2] [--header H] [--prefix P]
hushkey-mcp vault approve NAME off|write|all   ask you before sending
hushkey-mcp vault list              key names and allowed hosts (never values)
hushkey-mcp vault remove NAME
hushkey-mcp names add "Ethan Walker" | names list | names remove "Ethan Walker"
hushkey-mcp ai list                 AIs hush_ask can use
hushkey-mcp ai model AI MODEL       default model for an AI
hushkey-mcp try "some text"         see what the AI would see
hushkey-mcp receipts [all]          what Hushkey did (UTC)
hushkey-mcp forget                  clear all placeholders
hushkey-mcp approve [CODE]          list waiting requests, or allow one
hushkey-mcp deny CODE               refuse a waiting request
hushkey-mcp doctor [--json]         check that Hushkey is ready on this computer
hushkey-mcp where                   show the data folder
```

Keys that use a header other than `Authorization: Bearer`: for example `--header x-api-key --prefix ""`.

## Where your data lives

Everything stays in one folder on your computer: `~/.hushkey` (or the folder in `HUSHKEY_HOME`). Nothing is sent to Hushkey. There is no Hushkey server.

| File | What |
|---|---|
| `vault.enc` | your keys, encrypted (AES-256-GCM) |
| `map.enc` | placeholders and their real values, encrypted |
| `master.key` | the key for the two files above, readable only by you |
| `config.json` | your names list |
| `receipts.jsonl` | counts and types only, UTC |

Said plainly: the encryption protects the files if they are copied on their own, for example into a backup or a sync folder. It does not protect against a program that can already read every file as you.

## Limits, said honestly

- Detection is pattern based. It will miss some things (names you did not add, unusual key formats) and can sometimes hide something that is not private. Check `try` with your own text.
- `hush_ask` sends the shielded text to the AI you chose, under your own account with that AI. Their terms and data rules apply to what they receive.
- Shield protects what goes **out through Hushkey**. If your agent sends text another way, Hushkey cannot see it.
- Approve-to-send stops an agent that runs on its own. It does not stop someone who already controls your computer or your terminal.
- Early preview. Not audited. Do not rely on it alone for anything critical.

## Security

Found a problem? Please report it privately: open the **Security** tab of this repo and click **Report a vulnerability**. What counts, and what Hushkey does not protect against, is in [SECURITY.md](SECURITY.md).

## Development

```bash
npm test
```

No dependencies. Tests run on Node's built-in test runner, including a real stdio MCP session.

## License

MIT
