# Changelog

## 0.4.0 · 2026-12-15 (UTC)

- Approve-to-send: a key can ask for your OK before Hushkey sends with it, for `hush_use` and `hush_ask`.
  - Rules per key: `off` (default), `write` (POST, PUT, PATCH, DELETE), `all`.
  - Set with `vault add ... --approve write` or `vault approve NAME write`.
  - In apps that support MCP elicitation: an Allow / Decline prompt with the exact method, URL and key name.
  - Elsewhere: `hushkey-mcp approve CODE` in your own terminal, typed `yes`. One exact request, once, within 10 minutes. `approve` refuses to run without a real terminal.
  - `deny CODE` refuses. Approvals and refusals show in receipts (no values).
- `doctor` now shows which keys send without asking.
- `vault list` shows each key's approval rule.

## 0.3.0 · 2026-12-15 (UTC)

- New command `doctor`: checks that Hushkey is ready on this computer and says how to fix each problem.
  - Node.js version, data folder can be written (and is private on Mac/Linux).
  - Vault opens. Shows key names only, never values.
  - Shield self test: hides and restores test values, then puts the placeholder file back exactly as it was.
  - MCP server answers and lists its tools.
  - Which AIs `hush_ask` is ready for, and keys locked to the wrong host.
  - Finds Hushkey in Claude Desktop, Claude Code, Cursor, VS Code and Windsurf configs. Flags broken JSON, `mcpServers` vs `servers` in VS Code, and plain `npx` on Windows.
- `doctor --json` for machine output. Exit code 1 when something needs fixing.

## 0.2.1 · 2026-12-15 (UTC)

- Security policy (`SECURITY.md`): how to report a problem privately, what is in scope, and what Hushkey does not protect against.
- Private vulnerability reporting is on for this repo.
- README: Windows config (`cmd /c npx`) for apps that cannot start `npx` directly, and `.mcp.json` for Claude Code.
- `--version` prints 0.2.1. No other code changes.

## 0.2.0 · 2026-12-15 (UTC)

- New tool `hush_ask`: hide private details, ask Claude, ChatGPT, Gemini, Grok, DeepSeek, Mistral or any OpenRouter model with your own vault key, and restore the answer.
- Keys for `hush_ask` are only sent to each AI's official host, and only if the vault key allows that host.
- `show_sent: true` returns exactly what the other AI received.
- New commands: `ai list`, `ai model AI MODEL`.
- Receipts now record which AI and model were asked (counts only, UTC).

## 0.1.0 · 2026-12-15 (UTC)

- First early preview: `hush_shield`, `hush_restore`, `hush_use`, `hush_receipts`.
