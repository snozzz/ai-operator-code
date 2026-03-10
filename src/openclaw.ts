import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

type CliAgentPayload = {
  result?: {
    payloads?: Array<{
      text?: string | null;
    }>;
  };
};

type AgentReply = {
  final?: string;
  text?: string;
  output_text?: string;
};

async function callOpenClawCli(prompt: string): Promise<string> {
  const { stdout } = await execFileAsync("openclaw", [
    "agent",
    "--agent",
    "main",
    "--message",
    prompt,
    "--json"
  ]);

  const payload = JSON.parse(stdout) as CliAgentPayload;
  const text = payload.result?.payloads?.map((entry) => entry.text?.trim()).filter(Boolean).join("\n\n");
  if (!text) {
    throw new Error("OpenClaw CLI returned no text");
  }
  return text;
}

async function callOpenClawRpc(input: {
  gatewayUrl: string;
  token: string | null;
  prompt: string;
}): Promise<string> {
  const endpoint = input.gatewayUrl.replace(/^ws/, "http").replace(/\/$/, "");
  const response = await fetch(`${endpoint}/api/v1/rpc`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(input.token ? { authorization: `Bearer ${input.token}` } : {})
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "ai-operator-bot",
      method: "agent.run",
      params: {
        input: input.prompt
      }
    })
  });

  if (!response.ok) {
    throw new Error(`OpenClaw request failed with ${response.status}`);
  }

  const payload = (await response.json()) as { result?: AgentReply; error?: { message?: string } };
  if (payload.error) {
    throw new Error(payload.error.message || "OpenClaw RPC error");
  }

  const text = payload.result?.final ?? payload.result?.output_text ?? payload.result?.text;
  if (!text) {
    throw new Error("OpenClaw returned no text");
  }
  return text;
}

async function callOpenClaw(input: {
  gatewayUrl: string;
  token: string | null;
  prompt: string;
}): Promise<string> {
  try {
    return await callOpenClawCli(input.prompt);
  } catch {
    return callOpenClawRpc(input);
  }
}

export async function askOpenClaw(input: {
  gatewayUrl: string;
  token: string | null;
  prompt: string;
}): Promise<string> {
  return callOpenClaw(input);
}

export async function askOpenClawJson<T>(input: {
  gatewayUrl: string;
  token: string | null;
  prompt: string;
}): Promise<T> {
  const text = await callOpenClaw(input);
  return JSON.parse(text) as T;
}
