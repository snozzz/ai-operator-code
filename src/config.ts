import { config as loadEnv } from "dotenv";
import { z } from "zod";

loadEnv();

const schema = z.object({
  TELEGRAM_BOT_TOKEN: z.string().min(1),
  BOT_OWNER_ID: z.string().regex(/^\d+$/).optional(),
  OPENCLAW_URL: z.string().url().or(z.string().startsWith("ws://")).default("ws://127.0.0.1:18789"),
  OPENCLAW_TOKEN: z.string().optional(),
  WATCH_INTERVAL_MS: z.coerce.number().int().positive().default(300_000),
  PROJECT_DIR: z.string().min(1).default(process.cwd())
});

const parsed = schema.parse(process.env);

export const appConfig = {
  telegramBotToken: parsed.TELEGRAM_BOT_TOKEN,
  botOwnerId: parsed.BOT_OWNER_ID ?? null,
  openclawUrl: parsed.OPENCLAW_URL,
  openclawToken: parsed.OPENCLAW_TOKEN ?? null,
  watchIntervalMs: parsed.WATCH_INTERVAL_MS,
  projectDir: parsed.PROJECT_DIR
};
