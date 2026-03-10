import { createHash, randomUUID } from "node:crypto";

export function makeId(): string {
  return randomUUID().slice(0, 8);
}

export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export function truncate(text: string, limit = 350): string {
  if (text.length <= limit) {
    return text;
  }
  return `${text.slice(0, limit - 1)}…`;
}

export function chunkText(text: string, limit = 3500): string[] {
  if (text.length <= limit) {
    return [text];
  }

  const chunks: string[] = [];
  let rest = text;
  while (rest.length > limit) {
    chunks.push(rest.slice(0, limit));
    rest = rest.slice(limit);
  }
  if (rest.length > 0) {
    chunks.push(rest);
  }
  return chunks;
}
