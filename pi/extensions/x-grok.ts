import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { Type } from "typebox";
import { StringEnum } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const execFileAsync = promisify(execFile);
const GROK_X = path.join(os.homedir(), ".agents", "skills", "x-grok", "grok-x");

type Intent = "profile" | "monitor" | "freeform";

type Details = {
  status?: string;
  intent?: string;
  output?: string;
  code?: number;
  truncated?: boolean;
};

type XTaskParams = {
  task: string;
  intent?: Intent;
  write?: boolean;
  days?: number;
  format?: "text" | "md";
  out?: string;
  title?: string;
  model?: string;
  maxTurns?: number;
  timeout?: number;
};

function buildArgs(p: XTaskParams): { intent: Intent; args: string[] } {
  const intent = p.intent ?? "freeform";
  const task = (p.task ?? "").trim();

  const args: string[] = [];
  if (intent === "profile") {
    args.push("profile");
    if (task) args.push(task);
  } else if (intent === "monitor") {
    if (!task) throw new Error("intent=monitor requires a search term in `task`.");
    args.push("monitor", task);
    if (p.days !== undefined) args.push("--days", String(p.days));
  } else {
    if (!task) throw new Error("`task` is required.");
    args.push(task);
  }

  if (p.write) args.push("--write", "--confirm");
  if (p.format) args.push("--format", p.format);
  if (p.title) args.push("--title", p.title);
  if (p.out) args.push("--out", p.out);
  if (p.model) args.push("--model", p.model);
  if (p.maxTurns !== undefined) args.push("--max-turns", String(p.maxTurns));
  if (p.timeout !== undefined) args.push("--timeout", String(p.timeout));

  return { intent, args };
}

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "x_task",
    label: "X via Grok",
    description:
      "Run an X/Twitter task through the Grok Build CLI (read-only by default). Use for profile or growth analysis, benchmarking similar accounts, searching/reading posts, monitoring a term, or reading timeline/bookmarks/DMs. Returns the agent's answer as text, or writes it to a file with format=md and out. Writes (posting, DMs, lists) require write=true, which prompts the operator for approval; never set write=true unless the user explicitly asked to post.",
    promptSnippet: "Run an X/Twitter task via Grok (read-only by default)",
    promptGuidelines: [
      "Use x_task for anything involving X/Twitter data or posting.",
      "Default to read-only. Only set write=true after the user explicitly asks to post/reply/DM, and show the exact text before posting.",
      "Use intent=monitor with a `task` search term and optional `days` for a digest; intent=profile for a growth/niche analysis; otherwise leave intent unset and put the instruction in `task`.",
      "Use format=md with an `out` path when the user wants the result in a file (e.g. a PR comment or doc).",
      "Bound cost/time with maxTurns (default 40) and timeout (default 600).",
    ],
    parameters: Type.Object({
      task: Type.String({
        description:
          "The X instruction. For intent=monitor this is the search term; for intent=profile optional extra scope; otherwise the freeform instruction. A leading 'profile' or 'monitor <term>' is auto-detected.",
      }),
      intent: Type.Optional(StringEnum(["profile", "monitor", "freeform"] as const)),
      write: Type.Optional(
        Type.Boolean({ description: "Allow write tools (posting, replies/DMs, lists, bookmarks, blocks, mutes). Triggers an operator confirmation." }),
      ),
      days: Type.Optional(Type.Integer({ description: "Window in days for intent=monitor (default 7)." })),
      format: Type.Optional(StringEnum(["text", "md"] as const)),
      out: Type.Optional(Type.String({ description: "File path to write the rendered output to." })),
      title: Type.Optional(Type.String({ description: "Markdown heading for format=md." })),
      model: Type.Optional(Type.String({ description: "Grok model (default grok-4.7)." })),
      maxTurns: Type.Optional(Type.Integer({ description: "Cap agent turns to bound cost (default 40)." })),
      timeout: Type.Optional(Type.Integer({ description: "Run timeout in seconds (default 600)." })),
    }),

    async execute(
      _toolCallId,
      rawParams,
      signal,
      onUpdate,
      ctx,
    ): Promise<{ content: { type: "text"; text: string }[]; details: Details; isError?: boolean }> {
      const params = rawParams as XTaskParams;

      // Writes need an explicit operator decision.
      if (params.write === true) {
        let ok = false;
        try {
          ok = await ctx.ui.confirm("X write", "This can post, reply, or DM publicly. Approve?");
        } catch {
          ok = false;
        }
        if (!ok) {
          return {
            content: [{ type: "text", text: "x_task: write cancelled by operator (or no interactive UI to approve it). Run `grok-x --write --confirm` from the CLI to proceed." }],
            details: { status: "needs-op" },
            isError: true,
          };
        }
      }

      let intent: Intent;
      let args: string[];
      try {
        const parsed = buildArgs(params);
        intent = parsed.intent;
        args = parsed.args;
      } catch (e) {
        return {
          content: [{ type: "text", text: `x_task: ${(e as Error).message}` }],
          details: { status: "error" },
          isError: true,
        };
      }

      const timeoutSec = params.timeout ?? 600;
      onUpdate?.({ content: [{ type: "text", text: `Running grok-x (${intent})...` }], details: { status: "running", intent } });

      try {
        const { stdout } = await execFileAsync(GROK_X, args, {
          timeout: timeoutSec * 1000,
          maxBuffer: 8 * 1024 * 1024,
          signal,
        });
        let text = stdout.trim();
        let truncated = false;
        const MAX = 120_000;
        if (text.length > MAX) {
          text = `${text.slice(0, MAX)}\n...[truncated]`;
          truncated = true;
        }
        return {
          content: [{ type: "text", text: text || "(no output)" }],
          details: { status: "ok", intent, output: text, code: 0, truncated },
        };
      } catch (e) {
        if (signal?.aborted) {
          return {
            content: [{ type: "text", text: "x_task: cancelled." }],
            details: { status: "cancelled", intent },
            isError: true,
          };
        }
        const err = e as { code?: number; stdout?: string; stderr?: string };
        const msg =
          (err.stderr && err.stderr.trim()) || (err.stdout && err.stdout.trim()) || String(e);
        return {
          content: [{ type: "text", text: msg }],
          details: { status: "error", intent, code: err.code },
          isError: true,
        };
      }
    },
  });
}
