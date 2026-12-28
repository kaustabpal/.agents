import { getHashLength } from "pi-hashline-edit/src/config.ts";
import { computeContentHash } from "pi-hashline-edit/src/hashline.ts";
import { getReadSnapshotVersions, rememberReadSnapshot } from "pi-hashline-edit/src/read-snapshot.ts";
import { resolveMutationTargetPath } from "pi-hashline-edit/src/fs-write.ts";
import { resolveToCwd } from "pi-hashline-edit/src/path-utils.ts";

type Row = { text: string; line?: number; index: number };

// Hashline 0.9.0 numbers both sides of details.diff and pads deleted
// lines. Only the new side can supply references for the next tool call.
export async function editFeedback(
  path: string,
  cwd: string,
  session: string,
  diff: string,
  original: string,
) {
  const native = /^--- Anchors (\d+)-(\d+) ---\n/.exec(original);
  if (!native && !original.startsWith("Anchors omitted;")) return original;
  const target = await resolveMutationTargetPath(resolveToCwd(path, cwd));
  const [snapshot] = getReadSnapshotVersions(target, session);
  if (!snapshot) return original;
  const lines = snapshot.content.split("\n");
  const rows: Row[] = [];
  const groups: Row[][] = [];
  let group: Row[] | undefined;
  const removed = new RegExp("^- *([0-9]+) {" + (getHashLength() + 2) + "}(.*)$", "s");
  for (const raw of diff.split("\n")) {
    if (/^ +\.\.\.$/.test(raw)) continue;
    const deleted = removed.exec(raw);
    const match = deleted
      ? [raw, "-", deleted[1], "", deleted[2]]
      : /^([+ ]) *(\d+)#([^:]+):(.*)$/s.exec(raw);
    if (!match) return original;
    const [, sign, number, hash, text] = match;
    const line = Number(number);
    if (sign !== "-" && (lines[line - 1] !== text || computeContentHash(text) !== hash)) return original;
    const row: Row =
      sign === "-"
        ? { text: "- " + text, index: rows.length }
        : { text: sign + " " + number + "#" + hash + ":" + text, line, index: rows.length };
    rows.push(row);
    if (sign === " ") {
      group = undefined;
    } else {
      if (!group) {
        group = [];
        groups.push(group);
      }
      group.push(row);
    }
  }
  if (!groups.length) return original;

  const selected = new Set<Row>();
  let remaining = 3584; // Reserve space for the heading and omission counts.
  function take(row?: Row) {
    if (!row || selected.has(row) || selected.size >= 24) return;
    const size = Buffer.byteLength(row.text) + 1;
    if (size > remaining) return;
    selected.add(row);
    remaining -= size;
  }
  // Give distant changes a turn before filling in the middle of a large hunk.
  for (const changes of groups) {
    const first = changes[0].index;
    const after = first + changes.length;
    take(changes.find((r) => r.line) ?? rows[after] ?? rows[first - 1]);
  }
  for (const changes of groups) {
    take(changes[0]);
    take(changes.at(-1));
  }
  for (const changes of groups) for (const row of changes) take(row);
  for (const changes of groups) {
    take(rows[changes[0].index - 1]);
    take(rows[changes.at(-1)!.index + 1]);
  }
  const start = Number(native?.[1]);
  const end = Number(native?.[2]);
  for (const row of rows) if (row.line && row.line >= start && row.line <= end) take(row);

  const shown = new Set<number>();
  const output = ["Applied (+ new, - removed). Use LINE#HASH on current lines."];
  let previous = -1;
  let omitted = 0;
  for (const row of rows) {
    if (!selected.has(row)) {
      if (!row.text.startsWith(" ")) omitted++;
      continue;
    }
    if (previous >= 0 && row.index > previous + 1) output.push("...");
    output.push(row.text);
    previous = row.index;
    if (row.line) shown.add(row.line);
  }
  if (omitted)
    output.push(
      `Omitted ${omitted} changed line${omitted === 1 ? "" : "s"}. Read missing ranges before editing them.`,
    );

  // Hashline already granted visibility to the native response. Withdraw
  // any replaced, unshown part of that block and add only complete new rows.
  const trimNative =
    native && Array.from({ length: end - start + 1 }, (_, i) => start + i).some((line) => !shown.has(line));
  const viewedRanges = trimNative
    ? snapshot.viewedRanges.flatMap(({ start: a, end: b }) =>
        b < start || a > end
          ? [{ start: a, end: b }]
          : [
              { start: a, end: start - 1 },
              { start: end + 1, end: b },
            ].filter((r) => r.start <= r.end),
      )
    : [];
  for (const line of shown) viewedRanges.push({ start: line, end: line });
  const warnings = original.match(/\n\nWarnings:[\s\S]*$/)?.[0] ?? "";
  const result = output.join("\n") + warnings;
  rememberReadSnapshot(target, snapshot.content, {
    sessionKey: session,
    viewedRanges,
    fromEdit: !!trimNative,
  });
  return result;
}
