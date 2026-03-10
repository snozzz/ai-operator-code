# AI Operator Bot

Minimal Telegram AI Operator + Watcher bot.

## Features

- Telegram command bot
- Local todo list persistence
- URL watch list with polling + change detection
- Optional OpenClaw-backed `/idea`, `/summarize`, and `/code`
- Controlled local command runner in one project directory
- Git helpers for `init`, `status`, `commit`, and `push`

## Setup

1. Copy `.env.example` to `.env`
2. Fill:
   - `TELEGRAM_BOT_TOKEN`
   - `BOT_OWNER_ID`
   - `OPENCLAW_TOKEN` from `~/.openclaw/openclaw.json`
   - `PROJECT_DIR` for the single repo this bot is allowed to operate on
3. Install dependencies
4. Run the bot

## Commands

- `/help`
- `/status`
- `/plan <task>`
- `/exec <shell command>`
- `/task add <label> :: <command>`
- `/task list`
- `/task run`
- `/settings autocommit on|off`
- `/logs [run-id]`
- `/git status`
- `/git init`
- `/git commit <message>`
- `/git push [remote] [branch]`
- `/todo add <text>`
- `/todo list`
- `/todo done <id>`
- `/watch add <url> <label>`
- `/watch list`
- `/watch check`
- `/idea`
- `/summarize <text or URL>`
- `/code <task>`

## Notes

- This bot is intentionally scoped to one local project directory.
- Queued tasks are simple shell commands plus an optional auto-commit step.
- `gh auth login` is still required before GitHub push flows work against private or write-protected remotes.
- `/exec` runs inside `PROJECT_DIR`; keep this bot private.

## Dev

```bash
npm install
npm run dev
```
