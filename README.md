<p align="center">
  <img src="assets/banner.png" alt="Hushkey: use any AI, secrets stay home" width="100%">
</p>

<p align="center">
  <img src="assets/hush.png" width="88" alt="Hush, the Hushkey padlock"><br>
  <b>Hushkey</b>: the privacy shield and key vault for AI agents.<br>
  <a href="https://hushkey.cc">hushkey.cc</a> · <a href="https://x.com/hushkey_cc">@hushkey_cc</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/status-concept%20%C2%B7%20not%20live%20yet-5fe3a8?style=flat-square&labelColor=14161b" alt="status">
  <img src="https://img.shields.io/badge/protocol-MCP-5fe3a8?style=flat-square&labelColor=14161b" alt="MCP">
  <img src="https://img.shields.io/badge/package-not%20published-8b939e?style=flat-square&labelColor=14161b" alt="package not published">
</p>

> [!NOTE]
> Hushkey is in the **concept stage**. The website demos run in your browser and send nothing anywhere. The MCP package described below is **planned, not live yet**.

## The problem

AI agents now do real work: answer email, review contracts, pay invoices, call APIs. To do that, they send your private details to whichever AI they use, and they hold your API keys and wallet keys in plain text.

## What Hushkey does

Hushkey runs **on your computer**, between your agent and any AI.

### 🛡️ Shield: hide it before it leaves

```text
your agent wrote   →  Email Ethan at ethan@acme-mail.com about the $12,400 invoice
the AI receives    →  Email [NAME_1] at [EMAIL_1] about the [AMOUNT_1] invoice
answer, at home    →  "Hi Ethan, about the $12,400 invoice…"
```

Detects names, emails, phone numbers, wallet addresses, card numbers, secret keys and amounts. The real values stay in a local map and are put back into the answer.

### 🔑 Vault: keys stay home too

```text
the AI asks     →  hush_use(secret: "stripe", POST /v1/refunds)
Hushkey         →  finds "stripe" in the Vault, checks Rules, adds the real key
the service     →  200 OK
the AI gets     →  "refund done"   (no key, ever)
```

The AI only knows a key's **name**. There is no tool that returns a key. If the AI asks to see one, Hushkey refuses and writes it in the receipt.

### 🚦 Rules: a firewall for your agent

- Never send files from a folder (for example `/finance`)
- Only send to AIs on your approved list
- Block secret keys and seed words completely
- Spending limits for the wallet, for example **$50 a day**: anything over waits for you

### 🧾 Receipt: proof, not promises

Every call gets a receipt made on your computer: time in UTC, which AI, which kinds of data were hidden, and a SHA-256 fingerprint of the answer. Optional: anchor the fingerprint on a public chain.

## How it fits

```mermaid
sequenceDiagram
    participant A as Your agent
    participant H as Hushkey (your computer)
    participant AI as Any AI
    participant S as Service (API / chain)
    A->>H: hush_ask("Email Ethan about the $12,400 invoice")
    H->>H: Shield: Ethan → [NAME_1], $12,400 → [AMOUNT_1]
    H->>AI: "Email [NAME_1] about the [AMOUNT_1] invoice"
    AI-->>H: "Hi [NAME_1], about the [AMOUNT_1] invoice…"
    H-->>A: "Hi Ethan, about the $12,400 invoice…"
    A->>H: hush_use(secret: "stripe", POST /v1/refunds)
    H->>H: Rules check ✓, add real key
    H->>S: request with the real key
    S-->>H: 200 OK
    H-->>A: "refund done" + receipt
```

## Planned MCP tools

| Tool | What it does | Status |
|---|---|---|
| `hush_ask` | Hide, send to the AI you chose, restore. One call. | planned |
| `hush_shield` | Return the shielded text only. | planned |
| `hush_restore` | Swap placeholders back to the real values. | planned |
| `hush_use` | Call an API with a key from the Vault, by name. | planned |
| `hush_sign` | Sign a wallet payment, only inside your Rules. | planned |
| `hush_receipts` | Show what was hidden, sent where, and when. | planned |

Planned config (one entry in your MCP config):

```json
{
  "mcpServers": {
    "hushkey": {
      "command": "npx",
      "args": ["hushkey-mcp"]
    }
  }
}
```

> The `hushkey-mcp` package is **not published yet**. Do not install anything with that name until it is announced here and on hushkey.cc.

## Roadmap

- [x] Concept and live demo website: [hushkey.cc](https://hushkey.cc)
- [ ] Shield preview: local MCP server for a small group first
- [ ] Vault: `hush_use` and `hush_sign` with Rules
- [ ] Receipts with optional on-chain anchor
- [ ] Public release

## FAQ

**Does Hushkey see my data?** It runs on your computer. The real values never leave it.

**Which AIs work?** Any AI your agent already uses. The AI only sees placeholders and key names.

**Can the AI get a key out of the Vault?** No. Keys can be used, never shown.

**Is it live?** Not yet. This repo is where the first preview will appear.

---

<p align="center"><sub>Hushkey · the privacy shield for AI agents · <a href="https://hushkey.cc">hushkey.cc</a></sub></p>
