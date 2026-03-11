import { resolve } from "node:path";
import { Bot, Context } from "grammy";
import { appConfig } from "./config.js";
import { askOpenClaw } from "./openclaw.js";
import { planTasks } from "./planner.js";
import { TaskRunner } from "./runner.js";
import { StateStore } from "./state.js";
import { BotState, QueuedTask, TaskRun, TodoItem, WatchItem } from "./types.js";
import { chunkText, makeId, truncate } from "./utils.js";
import { pollWatch } from "./watchers.js";

type BotContext = Context;

const store = new StateStore(resolve(process.cwd(), "data/state.json"));
const bot = new Bot<BotContext>(appConfig.telegramBotToken);
const runner = new TaskRunner();

let state: BotState = await store.load();

function isAllowed(ctx: BotContext): boolean {
  if (!appConfig.botOwnerId) {
    return true;
  }
  return String(ctx.from?.id ?? "") === appConfig.botOwnerId;
}

async function persist(): Promise<void> {
  await store.save(state);
}

function helpText(): string {
  return [
    "AI Operator + Watcher",
    "",
    `/status - bot, run, and git summary for ${appConfig.projectDir}`,
    "/help - show commands",
    "/plan <task> - ask OpenClaw for an implementation plan",
    "/draft <request> - turn one request into queued tasks",
    "/exec <shell command> - run one command in the project directory",
    "/task add <label> :: <command> - queue a task",
    "/task list - list queued tasks",
    "/task run - run the next queued task",
    "/settings autocommit on|off - toggle auto commit after successful queued runs",
    "/logs [run-id] - show logs for the latest or selected run",
    "/git status - show repo status",
    "/git init - initialize a git repository here",
    "/git commit <message> - git add -A and commit",
    "/git push [remote] [branch] - push HEAD (requires repo + auth)",
    "/todo add <text> - create a todo",
    "/todo list - list todos",
    "/todo done <id> - mark todo done",
    "/watch add <url> <label> - track a page",
    "/watch list - list watched pages",
    "/watch check - poll all watched pages now",
    "/idea - get a fresh AI automation idea",
    "/summarize <text> - summarize with OpenClaw"
  ].join("\n");
}

function formatTodo(todo: TodoItem): string {
  return `${todo.done ? "x" : "•"} ${todo.id} ${todo.text}`;
}

function formatWatch(watch: WatchItem): string {
  return `• ${watch.id} ${watch.label}\n  ${watch.url}\n  last: ${watch.lastCheckedAt ?? "never"}${watch.lastChangeAt ? `\n  changed: ${watch.lastChangeAt}` : ""}`;
}

function formatTask(task: QueuedTask): string {
  return `${task.id} ${task.label}\nautoCommit: ${task.autoCommit ? "on" : "off"}\ncommand: ${task.command}`;
}

function latestRun(): TaskRun | null {
  return state.runs[0] ?? null;
}

function formatRun(run: TaskRun): string {
  return [
    `${run.id} ${run.label}`,
    `status: ${run.status}`,
    `command: ${run.command}`,
    `started: ${run.startedAt}`,
    `finished: ${run.finishedAt ?? "running"}`,
    `exit: ${run.exitCode ?? "running"}`
  ].join("\n");
}

async function sendLongMessage(chatId: number, text: string): Promise<void> {
  for (const chunk of chunkText(text)) {
    await bot.api.sendMessage(chatId, chunk);
  }
}

async function recordRun(run: TaskRun): Promise<void> {
  const existingIndex = state.runs.findIndex((entry) => entry.id === run.id);
  if (existingIndex >= 0) {
    state.runs[existingIndex] = run;
  } else {
    state.runs.unshift(run);
    state.runs = state.runs.slice(0, 20);
  }
  await persist();
}

async function runCommandForOwner(ctx: BotContext, label: string, command: string): Promise<void> {
  if (runner.isBusy()) {
    await ctx.reply("A run is already in progress. Use /status or /logs first.");
    return;
  }

  const chatId = ctx.chat?.id;
  await runner.run({
    label,
    command,
    cwd: appConfig.projectDir,
    hooks: {
      onStart: async (run) => {
        await recordRun(run);
        if (chatId) {
          await bot.api.sendMessage(chatId, `Run started\n\n${formatRun(run)}`);
        }
      },
      onChunk: async (run, chunk) => {
        await recordRun(run);
        if (chatId) {
          await sendLongMessage(chatId, `Run ${run.id} update\n\n${chunk}`);
        }
      },
      onFinish: async (run) => {
        await recordRun(run);
        if (chatId) {
          const tail = run.logs.slice(-3).join("\n\n") || "No output.";
          await sendLongMessage(chatId, `Run finished\n\n${formatRun(run)}\n\nRecent output:\n${tail}`);
        }
      }
    }
  });
}

async function runQueuedTask(ctx: BotContext, task: QueuedTask): Promise<void> {
  await runCommandForOwner(ctx, task.label, task.command);

  const finished = latestRun();
  if (!finished || finished.status !== "succeeded" || !task.autoCommit) {
    return;
  }

  const message = JSON.stringify(`bot: ${task.label}`);
  await runCommandForOwner(ctx, "auto-commit", `git add -A && git commit -m ${message}`);
}

async function getGitSummary(): Promise<string> {
  const run = await runner.run({
    label: "git-status",
    command: "git rev-parse --is-inside-work-tree >/dev/null 2>&1 && git status --short --branch || echo NOT_A_GIT_REPO",
    cwd: appConfig.projectDir
  });
  return run.logs.map((entry) => entry.replace(/^\[(stdout|stderr)\]\s*/, "")).join("\n") || "No output.";
}

async function handlePlan(ctx: BotContext, task: string): Promise<void> {
  if (!task) {
    await ctx.reply("Usage: /plan <task>");
    return;
  }
  if (!appConfig.openclawToken) {
    await ctx.reply(`Task captured: ${task}`);
    return;
  }
  const reply = await askOpenClaw({
    gatewayUrl: appConfig.openclawUrl,
    token: appConfig.openclawToken,
    prompt: `You are planning work for the project at ${appConfig.projectDir}. Give a concise implementation plan for this task and the first practical coding step:\n\n${task}`
  });
  await ctx.reply(reply);
}

async function handleDraft(ctx: BotContext, request: string): Promise<void> {
  if (!request) {
    await ctx.reply("Usage: /draft <request>");
    return;
  }

  const tasks = await planTasks({
    gatewayUrl: appConfig.openclawUrl,
    token: appConfig.openclawToken,
    projectDir: appConfig.projectDir,
    request
  });

  if (tasks.length === 0) {
    await ctx.reply("No tasks generated.");
    return;
  }

  const queued = tasks.map((task) => ({
    id: makeId(),
    label: task.label,
    command: task.command,
    createdAt: new Date().toISOString(),
    autoCommit: state.settings.autoCommit
  }));

  state.queue.push(...queued);
  await persist();
  if (!ctx.chat) {
    await ctx.reply(`Queued ${queued.length} tasks.`);
    return;
  }
  await sendLongMessage(ctx.chat.id, `Queued ${queued.length} tasks\n\n${queued.map(formatTask).join("\n\n")}`);
}

bot.command("status", async (ctx) => {
  const run = latestRun();
  const gitSummary = runner.isBusy() ? "Run in progress; git summary deferred." : await getGitSummary();
  const lines = [
    `project: ${appConfig.projectDir}`,
    `runner: ${runner.isBusy() ? "busy" : "idle"}`,
    `queue: ${state.queue.length}`,
    `autoCommit: ${state.settings.autoCommit ? "on" : "off"}`,
    "",
    "latest run:",
    run ? formatRun(run) : "none",
    "",
    "git:",
    gitSummary
  ];
  await sendLongMessage(ctx.chat.id, lines.join("\n"));
});

bot.use(async (ctx, next) => {
  if (!isAllowed(ctx)) {
    await ctx.reply("Access denied for this bot.");
    return;
  }
  await next();
});

bot.command("start", async (ctx) => {
  await ctx.reply(helpText());
});

bot.command("help", async (ctx) => {
  await ctx.reply(helpText());
});

bot.command("idea", async (ctx) => {
  const prompt = "Give me one concise but interesting AI automation project idea for a Telegram operator bot. Include name, core loop, and why it is fun.";
  const reply = appConfig.openclawToken
    ? await askOpenClaw({ gatewayUrl: appConfig.openclawUrl, token: appConfig.openclawToken, prompt })
    : "Idea: Build a 'mood radar' bot that watches your saved links, notes patterns in what you read, and suggests one small action or project each day.";
  await ctx.reply(reply);
});

bot.command("summarize", async (ctx) => {
  const text = ctx.match?.trim();
  if (!text) {
    await ctx.reply("Usage: /summarize <text or URL>");
    return;
  }
  if (!appConfig.openclawToken) {
    await ctx.reply(`Summary stub:\n${truncate(text, 500)}`);
    return;
  }
  const reply = await askOpenClaw({
    gatewayUrl: appConfig.openclawUrl,
    token: appConfig.openclawToken,
    prompt: `Summarize this clearly and briefly:\n\n${text}`
  });
  await ctx.reply(reply);
});

bot.command("plan", async (ctx) => {
  const task = ctx.match?.trim();
  await handlePlan(ctx, task ?? "");
});

bot.command("exec", async (ctx) => {
  const command = ctx.match?.trim();
  if (!command) {
    await ctx.reply("Usage: /exec <shell command>");
    return;
  }
  await runCommandForOwner(ctx, "exec", command);
});

bot.command("draft", async (ctx) => {
  const request = ctx.match?.trim();
  await handleDraft(ctx, request ?? "");
});

bot.command("task", async (ctx) => {
  const input = ctx.match?.trim() ?? "";
  const [action, ...rest] = input.split(/\s+/).filter(Boolean);

  if (!action || action === "list") {
    const text = state.queue.length ? state.queue.map(formatTask).join("\n\n") : "Queue is empty.";
    await sendLongMessage(ctx.chat.id, text);
    return;
  }

  if (action === "add") {
    const body = input.slice("add".length).trim();
    const parts = body.split("::");
    if (parts.length < 2) {
      await ctx.reply("Usage: /task add <label> :: <command>");
      return;
    }
    const label = parts[0]?.trim();
    const command = parts.slice(1).join("::").trim();
    if (!label || !command) {
      await ctx.reply("Usage: /task add <label> :: <command>");
      return;
    }
    const task: QueuedTask = {
      id: makeId(),
      label,
      command,
      createdAt: new Date().toISOString(),
      autoCommit: state.settings.autoCommit
    };
    state.queue.push(task);
    await persist();
    await ctx.reply(`Queued ${task.id}`);
    return;
  }

  if (action === "run") {
    if (runner.isBusy()) {
      await ctx.reply("A run is already in progress.");
      return;
    }
    const task = state.queue.shift();
    if (!task) {
      await ctx.reply("Queue is empty.");
      return;
    }
    await persist();
    await ctx.reply(`Running queued task ${task.id}`);
    await runQueuedTask(ctx, task);
    return;
  }

  await ctx.reply("Usage: /task list | /task add <label> :: <command> | /task run");
});

bot.command("settings", async (ctx) => {
  const [key, value] = (ctx.match?.trim() ?? "").split(/\s+/).filter(Boolean);
  if (!key) {
    await ctx.reply(`autoCommit=${state.settings.autoCommit ? "on" : "off"}`);
    return;
  }
  if (key !== "autocommit" || !value || !["on", "off"].includes(value)) {
    await ctx.reply("Usage: /settings autocommit on|off");
    return;
  }
  state.settings.autoCommit = value === "on";
  await persist();
  await ctx.reply(`autoCommit=${state.settings.autoCommit ? "on" : "off"}`);
});

bot.command("logs", async (ctx) => {
  const requestedId = ctx.match?.trim();
  const run = requestedId ? state.runs.find((entry) => entry.id === requestedId) : latestRun();
  if (!run) {
    await ctx.reply("No matching run found.");
    return;
  }
  const payload = `${formatRun(run)}\n\n${run.logs.join("\n\n") || "No logs captured."}`;
  await sendLongMessage(ctx.chat.id, payload);
});

bot.command("git", async (ctx) => {
  const parts = ctx.match.trim().split(/\s+/).filter(Boolean);
  const action = parts[0];
  if (!action || action === "status") {
    await runCommandForOwner(ctx, "git-status", "git status --short --branch");
    return;
  }

  if (action === "init") {
    await runCommandForOwner(ctx, "git-init", "git init && git status --short --branch");
    return;
  }

  if (action === "commit") {
    const message = ctx.match.trim().slice("commit".length).trim();
    if (!message) {
      await ctx.reply("Usage: /git commit <message>");
      return;
    }
    const escaped = JSON.stringify(message);
    await runCommandForOwner(ctx, "git-commit", `git add -A && git commit -m ${escaped}`);
    return;
  }

  if (action === "push") {
    const remote = parts[1] ?? "origin";
    const branch = parts[2] ?? "HEAD";
    await runCommandForOwner(ctx, "git-push", `git push ${remote} ${branch}`);
    return;
  }

  await ctx.reply("Usage: /git status | /git init | /git commit <message> | /git push [remote] [branch]");
});

bot.on("message:text", async (ctx, next) => {
  const text = ctx.message.text.trim();
  if (!text || text.startsWith("/")) {
    await next();
    return;
  }

  if (text === "状态" || text.toLowerCase() === "status") {
    if (!ctx.chat) {
      await ctx.reply("No chat context.");
      return;
    }
    const run = latestRun();
    const gitSummary = runner.isBusy() ? "Run in progress; git summary deferred." : await getGitSummary();
    const lines = [
      `project: ${appConfig.projectDir}`,
      `runner: ${runner.isBusy() ? "busy" : "idle"}`,
      `queue: ${state.queue.length}`,
      `autoCommit: ${state.settings.autoCommit ? "on" : "off"}`,
      "",
      "latest run:",
      run ? formatRun(run) : "none",
      "",
      "git:",
      gitSummary
    ];
    await sendLongMessage(ctx.chat.id, lines.join("\n"));
    return;
  }

  const lowered = text.toLowerCase();
  if (lowered.startsWith("执行:") || lowered.startsWith("exec:")) {
    await runCommandForOwner(ctx, "exec", text.slice(text.indexOf(":") + 1).trim());
    return;
  }

  if (lowered.startsWith("计划:") || lowered.startsWith("plan:")) {
    await handlePlan(ctx, text.slice(text.indexOf(":") + 1).trim());
    return;
  }

  if (lowered.startsWith("总结:") || lowered.startsWith("summarize:")) {
    const body = text.slice(text.indexOf(":") + 1).trim();
    if (!body) {
      await ctx.reply("用法: 总结: <文本或链接>");
      return;
    }
    if (!appConfig.openclawToken) {
      await ctx.reply(`Summary stub:\n${truncate(body, 500)}`);
      return;
    }
    const reply = await askOpenClaw({
      gatewayUrl: appConfig.openclawUrl,
      token: appConfig.openclawToken,
      prompt: `Summarize this clearly and briefly:\n\n${body}`
    });
    await ctx.reply(reply);
    return;
  }

  await handleDraft(ctx, text);
});

bot.command("todo", async (ctx) => {
  const [action, ...rest] = ctx.match.trim().split(/\s+/).filter(Boolean);
  if (!action || action === "list") {
    const todos = state.todos.length ? state.todos.map(formatTodo).join("\n") : "No todos yet.";
    await ctx.reply(todos);
    return;
  }

  if (action === "add") {
    const text = rest.join(" ").trim();
    if (!text) {
      await ctx.reply("Usage: /todo add <text>");
      return;
    }
    const todo: TodoItem = {
      id: makeId(),
      text,
      createdAt: new Date().toISOString(),
      done: false
    };
    state.todos.unshift(todo);
    await persist();
    await ctx.reply(`Added todo ${todo.id}`);
    return;
  }

  if (action === "done") {
    const id = rest[0];
    const todo = state.todos.find((entry) => entry.id === id);
    if (!todo) {
      await ctx.reply("Todo not found.");
      return;
    }
    todo.done = true;
    await persist();
    await ctx.reply(`Marked ${todo.id} done.`);
    return;
  }

  await ctx.reply("Usage: /todo list | /todo add <text> | /todo done <id>");
});

bot.command("watch", async (ctx) => {
  const [action, ...rest] = ctx.match.trim().split(/\s+/).filter(Boolean);
  if (!action || action === "list") {
    const watches = state.watches.length ? state.watches.map(formatWatch).join("\n\n") : "No watches yet.";
    await ctx.reply(watches);
    return;
  }

  if (action === "add") {
    const [url, ...labelParts] = rest;
    if (!url || labelParts.length === 0) {
      await ctx.reply("Usage: /watch add <url> <label>");
      return;
    }
    const watch: WatchItem = {
      id: makeId(),
      url,
      label: labelParts.join(" "),
      createdAt: new Date().toISOString(),
      lastHash: null,
      lastStatus: null,
      lastCheckedAt: null,
      lastChangeAt: null
    };
    state.watches.unshift(watch);
    await persist();
    await ctx.reply(`Watching ${watch.label}`);
    return;
  }

  if (action === "check") {
    await ctx.reply(await runWatchPass());
    return;
  }

  await ctx.reply("Usage: /watch list | /watch add <url> <label> | /watch check");
});

async function runWatchPass(): Promise<string> {
  if (state.watches.length === 0) {
    return "No watches configured.";
  }

  const lines: string[] = [];
  for (const watch of state.watches) {
    const result = await pollWatch(watch);
    if (result.kind === "changed") {
      lines.push(`Changed: ${watch.label}\n${truncate(result.summary, 180)}`);
    } else if (result.kind === "unchanged") {
      lines.push(`Unchanged: ${watch.label}`);
    } else {
      lines.push(`Error: ${watch.label} (${result.message})`);
    }
  }
  await persist();
  return lines.join("\n\n");
}

setInterval(async () => {
  if (state.watches.length === 0) {
    return;
  }
  const report = await runWatchPass();
  if (appConfig.botOwnerId) {
    await bot.api.sendMessage(appConfig.botOwnerId, `Watcher tick\n\n${report}`);
  }
}, appConfig.watchIntervalMs);

bot.catch((error) => {
  console.error("Bot error", error.error);
});

console.log("AI Operator bot starting...");
await bot.start();
