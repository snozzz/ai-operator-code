import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { BotState } from "./types.js";

const defaultState: BotState = {
  todos: [],
  watches: [],
  runs: [],
  queue: [],
  settings: {
    autoCommit: false
  }
};

export class StateStore {
  constructor(private readonly filePath: string) {}

  async load(): Promise<BotState> {
    try {
      const raw = await readFile(this.filePath, "utf8");
      return {
        ...defaultState,
        ...JSON.parse(raw)
      } satisfies BotState;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        await this.save(defaultState);
        return defaultState;
      }
      throw error;
    }
  }

  async save(state: BotState): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, JSON.stringify(state, null, 2));
  }
}
