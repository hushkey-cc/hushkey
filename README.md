<p align="center">
  <img src="assets/banner.png" alt="Hushkey: use any AI, secrets stay home" width="100%">
</p>

<p align="center">
  <img src="assets/hush.png" width="88" alt="Hush, the Hushkey padlock"><br>
  <b>Hushkey</b>: the privacy shield and key vault for AI agents.<br>
  <a href="https://hushkey.cc">hushkey.cc</a> · <a href="https://x.com/hushkey_cc">@hushkey_cc</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-0.1.0%20early%20preview-5fe3a8?style=flat-square&labelColor=14161b" alt="version">
  <img src="https://img.shields.io/badge/protocol-MCP-5fe3a8?style=flat-square&labelColor=14161b" alt="MCP">
  <img src="https://img.shields.io/badge/dependencies-0-5fe3a8?style=flat-square&labelColor=14161b" alt="no dependencies">
  <img src="https://img.shields.io/badge/npm-not%20published%20yet-8b939e?style=flat-square&labelColor=14161b" alt="npm not published">
</p>

> [!NOTE]
> **0.1.0 is an early preview.** Four of the six tools work today: `hush_shield`, `hush_restore`, `hush_use`, `hush_receipts`. `hush_ask` and `hush_sign` are planned, not live yet. Not on npm yet: install from GitHub (below).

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

### 🔑 Vault: use a key without seeing it

You add a key from your own terminal. The AI never sees it, only its name.

```text
agent calls   →  hush_use(secret: "stripe", POST https://api.stripe.com/v1/refunds)
Hushkey       →  adds the key on your computer, checks the host is allowed, sends
agent gets    →  200 OK + the response, with the key scrubbed out
```

Each key is locked to the hosts you allow. A call to any other host is blocked before anything is sent. HTTPS only, no redirects followed, the agent cannot set the auth header itself.

### 🧾 Receipts

`hush_receipts` shows what happened today: calls, how many values were hidden, what was blocked. Counts and types only, never the values. Times are UTC.

## Tools

| Tool | Status | What it does |
|---|---|---|
| `hush_shield` | ✅ 0.1.0 | Hide private details, return the shielded text |
| `hush_restore` | ✅ 0.1.0 | Put the real values back (never keys) |
| `hush_use` | ✅ 0.1.0 | Call an API with a vault key, without seeing it |
| `hush_receipts` | ✅ 0.1.0 | The local record, UTC |
| `hush_ask` | planned | Shield, ask any AI, restore, in one call |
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

Restart the app. You should see the four `hush_` tools.

**2. Optional: add names and keys** in a terminal:

```bash
npx -y github:hushkey-cc/hushkey names add "Ethan Walker"
```

```bash
npx -y github:hushkey-cc/hushkey vault add stripe --host api.stripe.com
```

The second command asks you to paste the key. What you paste is not shown and is never sent to any AI.

**3. Try it without an agent:**

```bash
npx -y github:hushkey-cc/hushkey try "Pay 500 USDC to 0x7a3F9c2b8e1d4a6f0b5c3e7d9a1f2b4c6d8e0a1b"
```

## All commands

```text
hushkey-mcp                         start the MCP server (your agent runs this)
hushkey-mcp vault add NAME --host HOST [--host HOST2] [--header H] [--prefix P]
hushkey-mcp vault list              key names and allowed hosts (never values)
hushkey-mcp vault remove NAME
hushkey-mcp names add "Ethan Walker" | names list | names remove "Ethan Walker"
hushkey-mcp try "some text"         see what the AI would see
hushkey-mcp receipts [all]          what Hushkey did (UTC)
hushkey-mcp forget                  clear all placeholders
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
- Shield protects what goes **out through Hushkey**. If your agent sends text another way, Hushkey cannot see it.
- Early preview. Not audited. Do not rely on it alone for anything critical.

## Development

```bash
npm test
```

No dependencies. Tests run on Node's built-in test runner, including a real stdio MCP session.

## License

MIT
