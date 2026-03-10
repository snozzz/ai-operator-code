export type TodoItem = {
  id: string;
  text: string;
  createdAt: string;
  done: boolean;
};

export type WatchItem = {
  id: string;
  label: string;
  url: string;
  createdAt: string;
  lastHash: string | null;
  lastStatus: number | null;
  lastCheckedAt: string | null;
  lastChangeAt: string | null;
};

export type BotState = {
  todos: TodoItem[];
  watches: WatchItem[];
  runs: TaskRun[];
  queue: QueuedTask[];
  settings: AutomationSettings;
};

export type TaskRunStatus = "running" | "succeeded" | "failed";

export type TaskRun = {
  id: string;
  label: string;
  command: string;
  startedAt: string;
  finishedAt: string | null;
  status: TaskRunStatus;
  exitCode: number | null;
  logs: string[];
};

export type QueuedTask = {
  id: string;
  label: string;
  command: string;
  createdAt: string;
  autoCommit: boolean;
};

export type AutomationSettings = {
  autoCommit: boolean;
};
