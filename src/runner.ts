import { spawn } from "node:child_process";
import { TaskRun } from "./types.js";
import { makeId, truncate } from "./utils.js";

type RunHooks = {
  onStart?: (run: TaskRun) => Promise<void> | void;
  onChunk?: (run: TaskRun, chunk: string) => Promise<void> | void;
  onFinish?: (run: TaskRun) => Promise<void> | void;
};

export class TaskRunner {
  private activeRun: Promise<TaskRun> | null = null;

  isBusy(): boolean {
    return this.activeRun !== null;
  }

  async run(input: {
    label: string;
    command: string;
    cwd: string;
    hooks?: RunHooks;
  }): Promise<TaskRun> {
    if (this.activeRun) {
      throw new Error("Another run is already in progress.");
    }

    const promise = this.spawnRun(input);
    this.activeRun = promise;
    try {
      return await promise;
    } finally {
      this.activeRun = null;
    }
  }

  private async spawnRun(input: {
    label: string;
    command: string;
    cwd: string;
    hooks?: RunHooks;
  }): Promise<TaskRun> {
    const run: TaskRun = {
      id: makeId(),
      label: input.label,
      command: input.command,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      status: "running",
      exitCode: null,
      logs: []
    };

    await input.hooks?.onStart?.(run);

    return await new Promise<TaskRun>((resolve) => {
      const child = spawn("bash", ["-lc", input.command], {
        cwd: input.cwd,
        env: process.env
      });

      const append = async (source: "stdout" | "stderr", data: Buffer): Promise<void> => {
        const text = data.toString("utf8").trim();
        if (!text) {
          return;
        }
        const entry = `[${source}] ${truncate(text, 1800)}`;
        run.logs.push(entry);
        run.logs = run.logs.slice(-30);
        await input.hooks?.onChunk?.(run, entry);
      };

      child.stdout.on("data", (data: Buffer) => {
        void append("stdout", data);
      });
      child.stderr.on("data", (data: Buffer) => {
        void append("stderr", data);
      });

      child.on("close", async (code) => {
        run.exitCode = code ?? -1;
        run.finishedAt = new Date().toISOString();
        run.status = run.exitCode === 0 ? "succeeded" : "failed";
        await input.hooks?.onFinish?.(run);
        resolve(run);
      });
    });
  }
}
