import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const python = join(homedir(), ".pi", "agent", "drift", "python");
const script = fileURLToPath(new URL("./drift.py", import.meta.url));

export function excerpt(content: unknown): string | undefined {
  const raw =
    typeof content === "string"
      ? content
      : Array.isArray(content)
        ? content
            .filter((b) => b?.type === "text")
            .map((b) => b.text)
            .join(" ")
        : "";
  const text = raw
    .replace(/```[\s\S]*?(?:```|$)|https?:\/\/\S+|<[^>]+>|\S{55,}/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 512);
  if (/^(?:\[|\/|You are |# )/.test(text) || (text.match(/[a-zA-Z]{2,}/g)?.length ?? 0) < 5) return;
  return text;
}

export function attachDrift(pi: ExtensionAPI, redraw: () => void) {
  let alert: { session: string; label: "Drift detected" | "Drift preview"; userId?: string } | undefined;
  let cooldown = 0;
  let worker: ReturnType<typeof execFile> | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;

  function clear() {
    clearTimeout(expiry);
    worker?.kill();
    worker = undefined;
    if (alert) {
      alert = undefined;
      redraw();
    }
  }

  function reset() {
    clear();
    cooldown = 0;
  }

  function show(notice: NonNullable<typeof alert>) {
    alert = notice;
    expiry = setTimeout(clear, 45000);
    expiry.unref();
    redraw();
  }

  pi.registerCommand("drift-test", {
    description: "Show a labeled footer preview for 45 seconds",
    handler: async (_args, ctx) => {
      if (!ctx.hasUI) return;
      clear();
      show({ session: ctx.sessionManager.getSessionId(), label: "Drift preview" });
    },
  });

  pi.on("session_shutdown", reset);
  pi.on("session_start", reset);
  pi.on("session_tree", reset);
  pi.on("message_start", (event, ctx) => {
    if (!ctx.hasUI || event.message.role !== "user") return;
    clear();
    const text = excerpt(event.message.content);
    if (!text || !existsSync(python)) return;
    // Pi persists the current message after message_start. Never reuse
    // excerpts from a different branch or a previously active session.
    const session = ctx.sessionManager.getSessionId();
    const branch = ctx.sessionManager.getBranch();
    const recent = [text];
    for (let i = branch.length - 1; i >= 0 && recent.length < 6; i--) {
      const entry = branch[i];
      if (entry.type !== "message" || entry.message.role !== "user") continue;
      const prior = excerpt(entry.message.content);
      if (prior) recent.unshift(prior);
    }
    if (cooldown > 0) {
      cooldown--;
      return;
    }
    if (recent.length < 6) return;
    // Never block the agent. The worker receives bounded excerpts on stdin, never in argv.
    const child = execFile(
      python,
      ["-IB", script],
      {
        timeout: 5000,
        maxBuffer: 4096,
        env: { HOME: homedir(), OPENBLAS_NUM_THREADS: "1", VECLIB_MAXIMUM_THREADS: "1" },
      },
      (err, output) => {
        if (worker !== child) return;
        worker = undefined;
        if (err || output.trim() !== "1") return;
        if (ctx.sessionManager.getSessionId() !== session) return;
        // Accept only the same six qualifying prompts, now persisted.
        const entries = ctx.sessionManager.getBranch();
        let userId: string | undefined;
        let remaining = recent.length;
        for (let i = entries.length - 1; i >= 0 && remaining; i--) {
          const entry = entries[i];
          if (entry.type !== "message" || entry.message.role !== "user") continue;
          const saved = excerpt(entry.message.content);
          if (!saved) continue;
          if (saved !== recent[--remaining]) return;
          userId ??= entry.id;
        }
        if (remaining || !userId) return;
        cooldown = 4;
        show({ session, label: "Drift detected", userId });
      },
    );
    worker = child;
    child.stdin?.on("error", () => {});
    child.stdin?.end(JSON.stringify(recent));
  });
  return (ctx: ExtensionContext) => {
    if (!alert || alert.session !== ctx.sessionManager.getSessionId()) return;
    const { userId, label } = alert;
    if (userId && !ctx.sessionManager.getBranch().some((entry) => entry.id === userId)) return;
    return label;
  };
}

export function driftDivider(
  width: number,
  color: (text: string) => string,
  warn: (text: string) => string,
  label: "Drift detected" | "Drift preview" = "Drift detected",
) {
  const gap = Math.max(0, width - label.length);
  const left = Math.floor(gap / 2);
  const side = (size: number) => "─".repeat(Math.max(0, size - 1));
  return (
    color(side(left)) +
    (left ? " " : "") +
    warn(label.slice(0, width)) +
    (gap > left ? " " : "") +
    color(side(gap - left))
  );
}
