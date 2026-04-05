/**
 * gbrain-ingest-session hook
 *
 * Fires on command:new and command:reset in OpenClaw.
 * Serializes the current session transcript and ingests it into GBrain.
 *
 * Install: see HOOK.md for openclaw.json configuration.
 */

import { execSync } from "child_process";
import { writeFileSync, mkdirSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

type Message = {
  role: "user" | "assistant" | "system";
  content: string;
};

type HookEvent = {
  session?: {
    messages?: Message[];
    id?: string;
  };
};

export default async function handler(event: HookEvent): Promise<void> {
  const messages = event?.session?.messages ?? [];
  if (messages.length === 0) return;

  // Only ingest substantive sessions (at least 2 exchanges)
  const userMessages = messages.filter((m) => m.role === "user");
  if (userMessages.length < 2) return;

  // Serialize to a markdown transcript
  const sessionId = event?.session?.id ?? `session-${Date.now()}`;
  const date = new Date().toISOString().slice(0, 10);

  const lines: string[] = [
    `# Session Transcript — ${date}`,
    "",
  ];

  for (const msg of messages) {
    if (msg.role === "system") continue;
    const label = msg.role === "user" ? "**User**" : "**Assistant**";
    lines.push(`${label}: ${msg.content.trim()}`);
    lines.push("");
  }

  const transcript = lines.join("\n");

  // Write to a temp file and pipe to gbrain ingest
  const tmpDir = tmpdir();
  mkdirSync(tmpDir, { recursive: true });
  const tmpFile = join(tmpDir, `gbrain-session-${sessionId}.md`);
  writeFileSync(tmpFile, transcript, "utf-8");

  try {
    execSync(
      `gbrain ingest "${tmpFile}" --type conversation --ref "openclaw-session/${sessionId}"`,
      { stdio: "ignore" }
    );
  } catch {
    // gbrain not on PATH or ingest failed — silent failure, don't disrupt the session
  }
}
