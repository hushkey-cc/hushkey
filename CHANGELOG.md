# Changelog

## 0.2.0 · 2026-12-15 (UTC)

- New tool `hush_ask`: hide private details, ask Claude, ChatGPT, Gemini, Grok, DeepSeek, Mistral or any OpenRouter model with your own vault key, and restore the answer.
- Keys for `hush_ask` are only sent to each AI's official host, and only if the vault key allows that host.
- `show_sent: true` returns exactly what the other AI received.
- New commands: `ai list`, `ai model AI MODEL`.
- Receipts now record which AI and model were asked (counts only, UTC).

## 0.1.0 · 2026-12-15 (UTC)

- First early preview: `hush_shield`, `hush_restore`, `hush_use`, `hush_receipts`.
