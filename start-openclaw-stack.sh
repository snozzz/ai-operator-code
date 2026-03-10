#!/usr/bin/env bash
set -euo pipefail

OPENCLAW_PROJECT_DIR="/home/snoozy/dev/ai-operator-bot"

echo "[1/3] Starting OpenClaw daemon..."
openclaw daemon start

echo "[2/3] Checking OpenClaw status..."
openclaw daemon status

echo "[3/3] Starting AI Operator bot..."
cd "$OPENCLAW_PROJECT_DIR"
exec npm run dev
