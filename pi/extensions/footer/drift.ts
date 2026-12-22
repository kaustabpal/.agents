import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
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
  let visible = false;
  let recent: string[] = [];
  let cooldown = 0;
  let worker: ReturnType<typeof execFile> | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;

  function clear() {
    clearTimeout(expiry);
    worker?.kill();
    worker = undefined;
    if (visible) {
      visible = false;
      redraw();
    }
  }

  function reset() {
    clear();
    recent = [];
    cooldown = 0;
  }

  function show() {
    visible = true;
    expiry = setTimeout(clear, 45000);
    expiry.unref();
    redraw();
  }

  pi.registerCommand("drift-test", {
    description: "Preview the Drift detected footer for 45 seconds without changing the session",
    handler: async (_args, ctx) => {
      if (!ctx.hasUI) return;
      clear();
      show();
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
    // On resume, restore only the active branch. Pi sends message_start before persisting the message.
    if (!recent.length) {
      const branch = ctx.sessionManager.getBranch();
      for (let i = branch.length - 1; i >= 0 && recent.length < 5; i--) {
        const entry = branch[i];
        if (entry.type !== "message" || entry.message.role !== "user") continue;
        const prior = excerpt(entry.message.content);
        if (prior) recent.unshift(prior);
      }
    }
    recent = [...recent.slice(-5), text];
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
        cooldown = 4;
        show();
      },
    );
    worker = child;
    child.stdin?.on("error", () => {});
    child.stdin?.end(JSON.stringify(recent));
  });
  return () => visible;
}

export function driftDivider(
  width: number,
  color: (text: string) => string,
  warn: (text: string) => string,
) {
  const label = "Drift detected";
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
