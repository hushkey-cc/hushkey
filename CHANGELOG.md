# Changelog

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
