# Security

Hushkey handles API keys and private details, so we take reports seriously. Thank you for helping.

## Report a problem privately

Please **do not open a public issue** for a security problem.

Use GitHub's private report instead: open the **Security** tab of this repository and click **Report a vulnerability**. Only the maintainers can see it.

Please include:

- what you found and why it matters
- steps to reproduce it, with the Hushkey version (run `npx -y github:hushkey-cc/hushkey --version`)
- your operating system and MCP client (Claude Desktop, Claude Code, Cursor, …)

Never send a real key, password or private data in a report. Use made-up values.

We will reply as soon as we can, fix confirmed problems in a new version, and credit you in the changelog if you want.

## What is in scope

- A way for the AI or the agent to **read a vault key** (through any tool, error message, receipt or response)
- `hush_use` sending a key to a **host that is not allowed** for that key, or following a redirect
- Private values that should be hidden **reaching the AI** through `hush_ask` or `hush_shield`
- `hush_restore` putting back an API key or private key
- Real values written into `receipts.jsonl`
- Problems with how `vault.enc`, `map.enc` or `master.key` are created or stored

## What Hushkey does not protect against (said plainly)

These are known limits, not bugs:

- **Malware on your computer.** A program that can already read your files as you can read `master.key` too. The encryption protects the files if they are copied on their own (backup, sync folder), not against a program running as you.
- **Text that does not go through Hushkey.** If your agent sends something to an AI another way, Hushkey never sees it.
- **Pattern detection misses.** Names you did not add, and unusual key formats, can slip through. Some harmless text can be hidden by mistake. Check with `try`.
- **What the AI provider does** with the shielded text you send with `hush_ask`. Their terms apply.

## Status

Hushkey is an **early preview**. It has tests, no dependencies, and runs fully on your computer, but it has **not been audited**. Do not rely on it alone for anything critical.

## Supported versions

Only the latest version gets fixes.
