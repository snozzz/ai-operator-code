#!/usr/bin/env bash
set -euo pipefail

OPENCLAW_PROJECT_DIR="/home/snoozy/dev/ai-operator-bot"
NODE22_BIN_DIR="/home/snoozy/.nvm/versions/node/v22.22.1/bin"
NODE_BIN="$NODE22_BIN_DIR/node"
NPM_BIN="$NODE22_BIN_DIR/npm"
OPENCLAW_ENTRY="/home/snoozy/.nvm/versions/node/v22.22.1/lib/node_modules/openclaw/dist/index.js"
OPENCLAW_CONFIG="/home/snoozy/.openclaw/openclaw.json"
BOT_ENV_FILE="$OPENCLAW_PROJECT_DIR/.env"

export PATH="$NODE22_BIN_DIR:$PATH"

BOT_TOKEN="$(grep '^TELEGRAM_BOT_TOKEN=' "$BOT_ENV_FILE" | cut -d= -f2- || true)"
OPENCLAW_TELEGRAM_TOKEN="$("$NODE_BIN" -e "const fs=require('fs'); const path=process.argv[1]; const cfg=JSON.parse(fs.readFileSync(path,'utf8')); console.log(cfg?.channels?.telegram?.botToken || '')" "$OPENCLAW_CONFIG")"

if [[ -n "$BOT_TOKEN" && -n "$OPENCLAW_TELEGRAM_TOKEN" && "$BOT_TOKEN" == "$OPENCLAW_TELEGRAM_TOKEN" ]]; then
  echo "Error: ai-operator-bot and OpenClaw are using the same Telegram bot token."
  echo "One Telegram bot token can only be polled by one process."
  echo "Use a second BotFather token for ai-operator-bot, or disable Telegram in OpenClaw."
  exit 1
fi

echo "[0/4] Stopping old AI Operator bot processes..."
pkill -f "ai-operator-bot/node_modules/.bin/tsx watch src/index.ts" || true
pkill -f "ai-operator-bot/dist/index.js" || true

echo "[1/4] Starting OpenClaw daemon..."
"$NODE_BIN" "$OPENCLAW_ENTRY" daemon start

echo "[2/4] Checking OpenClaw status..."
"$NODE_BIN" "$OPENCLAW_ENTRY" daemon status || true

echo "[3/4] Building AI Operator bot..."
cd "$OPENCLAW_PROJECT_DIR"
"$NPM_BIN" run build

echo "[4/4] Starting AI Operator bot..."
exec "$NPM_BIN" run start
