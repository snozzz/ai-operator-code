import { WatchItem } from "./types.js";
import { sha256, truncate } from "./utils.js";

export type WatchPollResult =
  | { kind: "unchanged"; watch: WatchItem }
  | { kind: "changed"; watch: WatchItem; summary: string }
  | { kind: "error"; watch: WatchItem; message: string };

export async function pollWatch(watch: WatchItem): Promise<WatchPollResult> {
  try {
    const response = await fetch(watch.url, {
      headers: {
        "user-agent": "ai-operator-bot/0.1"
      }
    });

    const body = await response.text();
    const compact = body.replace(/\s+/g, " ").trim();
    const nextHash = sha256(compact);
    const now = new Date().toISOString();

    watch.lastStatus = response.status;
    watch.lastCheckedAt = now;

    if (watch.lastHash === nextHash) {
      return { kind: "unchanged", watch };
    }

    watch.lastHash = nextHash;
    watch.lastChangeAt = now;

    return {
      kind: "changed",
      watch,
      summary: truncate(compact, 500)
    };
  } catch (error) {
    return {
      kind: "error",
      watch,
      message: error instanceof Error ? error.message : String(error)
    };
  }
}
