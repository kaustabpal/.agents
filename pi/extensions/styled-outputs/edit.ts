import type { ExtensionAPI, ToolDefinition } from "@earendil-works/pi-coding-agent";
import { isDeepStrictEqual } from "node:util";
import { readFile, stat } from "node:fs/promises";
import { getReadSnapshotVersions, rangesCoverSpan } from "pi-hashline-edit/src/read-snapshot.ts";
import { resolveMutationTargetPath } from "pi-hashline-edit/src/fs-write.ts";
import { resolveToCwd } from "pi-hashline-edit/src/path-utils.ts";
import { getSessionKey } from "pi-hashline-edit/src/runtime.ts";
import { computeContentHash, type HashlineToolEdit } from "pi-hashline-edit/src/hashline.ts";
import { getReplaceTextEnabled } from "pi-hashline-edit/src/config.ts";

import { editFeedback } from "./feedback.js";

type Batch = { path: string; edits: HashlineToolEdit[] };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Do not guess at broken JSON, missing operands or an incomplete replacement.
function unpack(input: unknown) {
  if (!record(input) || !Object.hasOwn(input, "edits")) return input;
  let edits = input.edits;
  if (typeof edits === "string") {
    try {
      edits = JSON.parse(edits);
    } catch {
      throw new Error(
        "Invalid JSON in edits. Send an array of objects directly, not a quoted JSON string. No changes made.",
      );
    }
  }
  if (record(edits)) edits = [edits];
  return { ...input, edits };
}

// Only offer evidence from the last read. A failed edit must not count as a
// read, expand visible ranges, or clear Hashline's duplicate-insert guard.
async function evidence(batch: Batch, cwd: string, session: string) {
  const path = await resolveMutationTargetPath(resolveToCwd(batch.path, cwd));
  const [snapshot] = getReadSnapshotVersions(path, session);
  if (!snapshot) return;
  const size = await stat(path);
  if (!size.isFile() || size.size > 3 * snapshot.content.length + 3) return;
  const disk = (await readFile(path, "utf8")).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (disk !== snapshot.content) return;
  const lines = disk.split("\n");
  const shown = (i: number) => rangesCoverSpan(snapshot.viewedRanges, i, i);
  const hints = new Map<number, string>();
  let repaired = false;
  let unresolved = false;
  function check(ref: string) {
    const match = /^(\d+)#([^:\s]+)(?::(.*))?$/u.exec(ref);
    if (!match) {
      unresolved = true;
      return ref;
    }
    const i = Number(match[1]);
    const text = lines[i - 1];
    if (!shown(i) || text === undefined) {
      unresolved = true;
      return ref;
    }
    const hash = computeContentHash(text);
    if (match[2] === hash && (match[3] === undefined || match[3] === text)) return ref;
    if (hints.size < 6)
      hints.set(i, i + "#" + hash + ":" + (text.length > 160 ? text.slice(0, 157) + "..." : text));
    // A copied, complete, unique line is independent evidence of intent.
    // Never correct a bare LINE#HASH, prefix, whitespace drift or duplicate.
    if (text.trim() && match[3] === text && lines.indexOf(text) === lines.lastIndexOf(text)) {
      repaired = true;
      return i + "#" + hash + ":" + text;
    }
    unresolved = true;
    return ref;
  }
  const edits = batch.edits.map((item) => {
    const edit = { ...item };
    if (edit.pos) edit.pos = check(edit.pos);
    if (edit.end) edit.end = check(edit.end);
    return edit;
  });
  return {
    hints: [...hints.values()],
    corrected: repaired && !unresolved ? { path: batch.path, edits } : undefined,
  };
}

export function adaptiveTool(tool: ToolDefinition, pi: ExtensionAPI): ToolDefinition {
  if (tool.name !== "edit") return tool;
  const prepare = (raw: unknown) => {
    const batch = tool.prepareArguments!(unpack(raw)) as Batch;
    if (!batch.edits.length) throw new Error("Send a nonempty edits array. No changes made.");
    return batch;
  };

  // Pi emits the original arguments before tool_call hooks. Lens can reduce
  // an invalid batch to a writable subset. Never commit that subset.
  const pending = new Map<string, Batch>();
  pi.on("tool_execution_start", (event) => {
    if (event.toolName !== "edit") return;
    try {
      pending.set(event.toolCallId, structuredClone(prepare(event.args)));
    } catch {
      // Pi's prepareArguments will report the input error to the caller.
    }
  });
  pi.on("tool_execution_end", (event) => {
    pending.delete(event.toolCallId);
  });
  pi.on("session_shutdown", () => pending.clear());

  return {
    ...tool,
    description:
      "Batch edits on the original file. Copy pos and optional inclusive end as LINE#HASH from read. Use replace with lines (literal strings without prefixes, [] deletes), insert_before or insert_after with pos and lines. No overlaps." +
      (getReplaceTextEnabled()
        ? " For short unique substrings use replace_text with oldText and newText without prefixes."
        : ""),
    promptGuidelines: [],
    prepareArguments: prepare,
    async execute(id, input, signal, update, ctx) {
      const batch = prepare(input);
      const requested = pending.get(id);
      if (requested && !isDeepStrictEqual(requested, batch)) {
        throw new Error(
          "An edit hook modified the requested batch. Nothing written. Read again and submit the corrected batch.",
        );
      }
      const apply = async (request: Batch) => {
        const result = await tool.execute(id, request, signal, update, ctx);
        const details = result.details;
        const block = result.content[0];
        if (
          !record(details) ||
          details.classification !== "applied" ||
          typeof details.diff !== "string" ||
          result.content.length !== 1 ||
          block?.type !== "text"
        )
          return result;
        // The write has committed. Feedback failure must never trigger another edit.
        const text = await editFeedback(
          request.path,
          ctx.cwd,
          getSessionKey(ctx),
          details.diff,
          block.text,
        ).catch(() => block.text);
        return { ...result, content: [{ ...block, text }] };
      };
      try {
        return await apply(batch);
      } catch (error) {
        if (!(error instanceof Error) || !/^\[E_(STALE_ANCHOR|BAD_REF)\]/.test(error.message)) throw error;
        const info = await evidence(batch, ctx.cwd, getSessionKey(ctx)).catch(() => undefined);
        if (info?.corrected) return apply(info.corrected);
        if (!info?.hints.length) throw error;
        const reason = error.message.split(" Re-read the file")[0];
        throw new Error(
          reason +
            "\nPreviously read lines, verified unchanged on disk:\n" +
            info.hints.join("\n") +
            "\nIf the shown content matches your intended target, retry edit now with its exact LINE#HASH. Otherwise read the relevant range.",
        );
      }
    },
  };
}
