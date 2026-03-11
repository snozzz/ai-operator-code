# AI Operator Bot

A Telegram-controlled local development agent.

You talk to it in Telegram. It operates on one local project directory.

## What It Does

- runs shell commands in one project directory
- queues development tasks
- reports status and logs back to Telegram
- tracks simple todos
- watches URLs for changes
- helps with local git flow
- uses OpenClaw for planning and summaries

## Current Scope

This project is intentionally narrow:

- one bot owner
- one local project directory
- one task runner at a time
- no frontend
- no multi-user access

It is meant to be a private operator bot, not a public product.

## Setup

1. Copy `.env.example` to `.env`
2. Fill the required values:
   - `TELEGRAM_BOT_TOKEN`
   - `BOT_OWNER_ID`
   - `OPENCLAW_TOKEN`
   - `PROJECT_DIR`
3. Install dependencies:

```bash
npm install
```

4. Start the bot:

```bash
npm run dev
```

## Core Commands

- `/status`
  Shows project path, runner state, queue size, auto-commit state, latest run, and git summary.

- `/plan <task>`
  Asks OpenClaw for an implementation plan before you execute anything.

- `/draft <request>`
  Turns one natural-language request into queued tasks.

- `/exec <command>`
  Runs one shell command in `PROJECT_DIR`.

- `/task add <label> :: <command>`
  Adds a task to the queue.

- `/task list`
  Shows queued tasks.

- `/task run`
  Runs the next queued task.

- `/settings autocommit on|off`
  Enables or disables automatic commit after a successful queued run.

- `/logs [run-id]`
  Shows logs from the latest run or a selected run.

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

## Plain Text Mode

You can also talk to the bot without slash commands.

- `状态` or `status`
  Shows current bot and git status.

- `执行: <command>`
  Runs a shell command.

- `计划: <task>`
  Generates an implementation plan.

- `总结: <text or url>`
  Summarizes text or a link.

- Any other normal text
  Defaults to draft mode and turns your request into queued tasks.

## Example Workflow

```text
/plan 给这个项目加一个任务审批命令
/draft 给这个项目加一个 lint 命令并验证构建
/task add check :: npm run check
/task add build :: npm run build
/task run
/status
/git commit feat: add queued task execution
```

## Notes

- `/exec` and queued tasks run only inside `PROJECT_DIR`.
- Auto-commit only affects queued tasks.
- Remote pushes still require a valid git remote and GitHub auth.
- Keep the bot private. It can run real shell commands.
- Do not reuse the same Telegram bot token in both OpenClaw and this project unless one side disables Telegram polling.
