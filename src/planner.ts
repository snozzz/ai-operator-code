import { askOpenClaw, askOpenClawJson } from "./openclaw.js";

export type PlannedTask = {
  label: string;
  command: string;
};

export async function planTasks(input: {
  gatewayUrl: string;
  token: string | null;
  projectDir: string;
  request: string;
}): Promise<PlannedTask[]> {
  if (!input.token) {
    return [
      { label: "inspect", command: "git status --short --branch" },
      { label: "check", command: "npm run check" },
      { label: "build", command: "npm run build" }
    ];
  }

  try {
    return await askOpenClawJson<PlannedTask[]>({
      gatewayUrl: input.gatewayUrl,
      token: input.token,
      prompt: [
        `You are planning shell tasks for a single project at ${input.projectDir}.`,
        "Return only valid JSON.",
        "Return an array of 1 to 5 objects.",
        'Each object must have "label" and "command".',
        "Commands must be safe local dev commands for this repo.",
        "Do not return sudo, rm -rf, or git push.",
        `User request: ${input.request}`
      ].join("\n")
    });
  } catch {
    const text = await askOpenClaw({
      gatewayUrl: input.gatewayUrl,
      token: input.token,
      prompt: `Give 3 short local development steps for this request at ${input.projectDir}:\n\n${input.request}`
    });
    return text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 3)
      .map((line, index) => ({
        label: `step-${index + 1}`,
        command: `printf '%s\n' ${JSON.stringify(line)}`
      }));
  }
}
