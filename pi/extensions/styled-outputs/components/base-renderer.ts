import { Text, visibleWidth, type Component } from "@earendil-works/pi-tui";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { renderDiff, getMarkdownTheme } from "@earendil-works/pi-coding-agent";
import { CONFIG } from "../config.js";
import { applyColor, shortenPath, toolPrefix, errorPrefix } from "../utils.js";
import {
  makeText, toolHeader, branchLine, expandHint,
  outputLines, getFirstTextContent, errorLabel, renderPartial, doneLabel,
  ensureSpinner, clearSpinner, spinnerDot, groupTitleColor,
  formatExpandedLines,
} from "./tool-shared.js";
import { createMarkdownResult } from "./markdown-result.js";

const BASE_TITLE_COLOR = groupTitleColor("base");

// --- Read tool ---

export function renderReadCall(args: any, theme: Theme, ctx: any): Component {
  const path = shortenPath(args.file_path ?? args.path ?? "", ctx.cwd ?? process.cwd());
  const summary = applyColor(theme, CONFIG.tools.general.summaryColor, path);
  if (ctx.isPartial) {
    const frame = ensureSpinner(ctx);
    return makeText(ctx.lastComponent, toolHeader("Read", summary, theme, spinnerDot(theme, frame), undefined, BASE_TITLE_COLOR) + "\n" + renderPartial(theme));
  }
  clearSpinner(ctx);
  return makeText(ctx.lastComponent, toolHeader("Read", summary, theme, undefined, ctx.isError, BASE_TITLE_COLOR));
}

export function renderReadResult(result: any, options: { expanded: boolean; isPartial: boolean }, theme: Theme, ctx: any): Component {
  const raw = getFirstTextContent(result);
  // Strip anchors only for display, preserving raw reads and diagnostics.
  const text = result.details?.snapshotId && !ctx.args?.raw && !ctx.isError
    ? raw.replace(/^ *\d+#[A-Z]{2,4}:/gm, "")
    : raw;

  if (ctx.isError) {
    const lines = outputLines(text).filter((l: string) => l.trim().length > 0);
    if (!options.expanded) {
      return makeText(ctx.lastComponent, errorLabel(theme) + expandHint(theme));
    }
    const styled = lines.map((l: string) => applyColor(theme, CONFIG.tools.general.outputColor, l));
    return makeText(ctx.lastComponent, errorLabel(theme) + formatExpandedLines(styled, "tail", theme));
  }

  const nonEmptyLines = outputLines(text).filter((l: string) => l.trim().length > 0);
  const count = nonEmptyLines.length > 0 ? { label: "lines", value: nonEmptyLines.length } : undefined;

  if (!options.expanded) {
    return makeText(ctx.lastComponent, doneLabel(theme, count) + (nonEmptyLines.length > 0 ? expandHint(theme) : ""));
  }

  // Use MarkdownResult for .md files
  const filePath = ctx.args?.file_path ?? ctx.args?.path ?? "";
  if (filePath.endsWith(".md")) {
    return createMarkdownResult(doneLabel(theme, count), text, getMarkdownTheme(), "head-tail", theme, true);
  }

  const styled = nonEmptyLines.map((l: string) => applyColor(theme, CONFIG.tools.general.outputColor, l));
  return makeText(ctx.lastComponent, doneLabel(theme, count) + formatExpandedLines(styled, "head-tail", theme));
}

// --- Grep tool ---

export function renderGrepCall(args: any, theme: Theme, ctx: any): Component {
  const pattern = args.pattern ?? "";
  const searchPath = shortenPath(args.path ?? ".", ctx.cwd ?? process.cwd());
  let summary = applyColor(theme, CONFIG.tools.general.summaryColor, `${pattern} in ${searchPath}`);
  if (args.glob) summary += applyColor(theme, CONFIG.tools.general.outputColor, ` (${args.glob})`);
  if (ctx.isPartial) {
    const frame = ensureSpinner(ctx);
    return makeText(ctx.lastComponent, toolHeader("Grep", summary, theme, spinnerDot(theme, frame), undefined, BASE_TITLE_COLOR) + "\n" + renderPartial(theme));
  }
  clearSpinner(ctx);
  return makeText(ctx.lastComponent, toolHeader("Grep", summary, theme, undefined, ctx.isError, BASE_TITLE_COLOR));
}

export function renderGrepResult(result: any, options: { expanded: boolean; isPartial: boolean }, theme: Theme, ctx: any): Component {
  const text = getFirstTextContent(result);
  const lines = outputLines(text).filter((l: string) => l.trim().length > 0);

  if (ctx.isError) {
    if (!options.expanded) {
      return makeText(ctx.lastComponent, errorLabel(theme) + expandHint(theme));
    }
    const styled = lines.map((l: string) => applyColor(theme, CONFIG.tools.general.outputColor, l));
    return makeText(ctx.lastComponent, errorLabel(theme) + formatExpandedLines(styled, "tail", theme));
  }

  const lineCount = text === "No matches found" ? 0 : lines.length;
  const count = lineCount > 0 ? { label: "matches", value: lineCount } : undefined;

  if (!options.expanded) {
    return makeText(ctx.lastComponent, doneLabel(theme, count) + (lineCount > 0 ? expandHint(theme) : ""));
  }

  const styled = lines.map((l: string) => applyColor(theme, CONFIG.tools.general.outputColor, l));
  return makeText(ctx.lastComponent, doneLabel(theme, count) + formatExpandedLines(styled, "head", theme));
}

// --- Find tool ---

export function renderFindCall(args: any, theme: Theme, ctx: any): Component {
  const pattern = args.pattern ?? "";
  const searchPath = shortenPath(args.path ?? ".", ctx.cwd ?? process.cwd());
  let summary = applyColor(theme, CONFIG.tools.general.summaryColor, `${pattern} in ${searchPath}`);
  if (ctx.isPartial) {
    const frame = ensureSpinner(ctx);
    return makeText(ctx.lastComponent, toolHeader("Find", summary, theme, spinnerDot(theme, frame), undefined, BASE_TITLE_COLOR) + "\n" + renderPartial(theme));
  }
  clearSpinner(ctx);
  return makeText(ctx.lastComponent, toolHeader("Find", summary, theme, undefined, ctx.isError, BASE_TITLE_COLOR));
}

export function renderFindResult(result: any, options: { expanded: boolean; isPartial: boolean }, theme: Theme, ctx: any): Component {
  const text = getFirstTextContent(result);
  const items = outputLines(text).filter((l: string) => l.trim().length > 0);

  if (ctx.isError) {
    if (!options.expanded) {
      return makeText(ctx.lastComponent, errorLabel(theme) + expandHint(theme));
    }
    const styled = items.map((l: string) => applyColor(theme, CONFIG.tools.general.outputColor, l));
    return makeText(ctx.lastComponent, errorLabel(theme) + formatExpandedLines(styled, "tail", theme));
  }

  const itemCount = text === "No files found matching pattern" ? 0 : items.length;
  const count = itemCount > 0 ? { label: "files", value: itemCount } : undefined;

  if (!options.expanded) {
    return makeText(ctx.lastComponent, doneLabel(theme, count) + (itemCount > 0 ? expandHint(theme) : ""));
  }

  const styled = items.map((item: string) => {
    const isDir = item.endsWith("/");
    return isDir
      ? applyColor(theme, "accent", theme.bold(item))
      : applyColor(theme, CONFIG.tools.general.outputColor, item);
  });
  return makeText(ctx.lastComponent, doneLabel(theme, count) + formatExpandedLines(styled, "head", theme));
}

// --- Bash tool ---

export function renderBashCall(args: any, theme: Theme, ctx: any): Component {
  const cmd = args.command ?? "";
  const maxPreview = 60;
  const preview = cmd.length > maxPreview ? cmd.slice(0, maxPreview) + "…" : cmd;
  const summary = applyColor(theme, CONFIG.tools.general.summaryColor, preview);
  const marker = ctx.isPartial ? spinnerDot(theme, ensureSpinner(ctx))
    : ctx.isError ? errorPrefix(theme) : toolPrefix(theme);
  if (!ctx.isPartial) clearSpinner(ctx);

  // Wrap only the body so every continuation starts under the B in Bash.
  const prefix = marker + " ";
  const title = applyColor(theme, BASE_TITLE_COLOR, theme.bold("Bash"));
  const status = ctx.isPartial ? new Text(renderPartial(theme), 0, 0) : undefined;
  return hangingText(prefix, title + " " + summary, status);
}

function hangingText(prefix: string, text: string, status?: Text): Component {
  const indent = visibleWidth(prefix);
  const body = new Text(text, 0, 0);
  return {
    invalidate() {
      body.invalidate();
      status?.invalidate();
    },
    render(width: number) {
      const pad = width > indent ? " ".repeat(indent) : "";
      const lines = body.render(width - pad.length).map((line, i) =>
        (i === 0 && pad ? prefix : pad) + line);
      if (status) lines.push(...status.render(width));
      return lines;
    },
  };
}

// Remove only the formatter's indent, preserving whitespace in command output.
function bashOutput(text: string, theme: Theme): Component {
  const prefix = branchLine("", theme);
  const pad = " ".repeat(visibleWidth(prefix));
  const body = text.slice(prefix.length).split("\n").map((line, i) =>
    i && line.startsWith(pad) ? line.slice(pad.length) : line).join("\n");
  return hangingText(prefix, body);
}

export function renderBashResult(result: any, options: { expanded: boolean; isPartial: boolean }, theme: Theme, ctx: any): Component {
  if (result.details?.backgroundJob) {
    return bashOutput(branchLine(theme.fg("accent", "Background job " + result.details.backgroundJob + " · /jobs"), theme), theme);
  }
  const output = getFirstTextContent(result);
  const nonEmptyLines = outputLines(output).filter((l: string) => l.trim().length > 0);

  if (ctx.isError) {
    const exitMatch = output.match(/Command exited with code (\d+)/);
    const exitCode = exitMatch ? parseInt(exitMatch[1], 10) : null;
    const isAborted = output.includes("Command aborted") || output.includes("Command timed out");
    const statusText = exitCode !== null
      ? `Exit ${exitCode}`
      : isAborted ? "Aborted" : "Failed";
    const display = branchLine(applyColor(theme, CONFIG.tools.toolError.labelColor, statusText), theme);
    if (!options.expanded) {
      return bashOutput(display + expandHint(theme), theme);
    }
    const styled = nonEmptyLines.map((l: string) => applyColor(theme, CONFIG.tools.general.outputColor, l));
    return bashOutput(display + formatExpandedLines(styled, "tail", theme), theme);
  }

  const count = nonEmptyLines.length > 0 ? { label: "lines", value: nonEmptyLines.length } : undefined;

  if (!options.expanded) {
    return bashOutput(doneLabel(theme, count) + (nonEmptyLines.length > 0 ? expandHint(theme) : ""), theme);
  }

  const styled = nonEmptyLines.map((l: string) => applyColor(theme, CONFIG.tools.general.outputColor, l));
  return bashOutput(doneLabel(theme, count) + formatExpandedLines(styled, "tail", theme), theme);
}

// --- Edit tool ---

export function renderEditCall(args: any, theme: Theme, ctx: any): Component {
  const path = shortenPath(args.path ?? "", ctx.cwd ?? process.cwd());
  const operations = args.edits ?? [];
  ctx.state.editCount = operations.length;
  const summary = applyColor(theme, CONFIG.tools.general.summaryColor, path);
  if (ctx.isPartial) {
    const frame = ensureSpinner(ctx);
    return makeText(ctx.lastComponent, toolHeader("Edit", summary, theme, spinnerDot(theme, frame), undefined, BASE_TITLE_COLOR) + "\n" + renderPartial(theme));
  }
  clearSpinner(ctx);
  return makeText(ctx.lastComponent, toolHeader("Edit", summary, theme, undefined, ctx.isError, BASE_TITLE_COLOR));
}

export function renderEditResult(result: any, options: { expanded: boolean; isPartial: boolean }, theme: Theme, ctx: any): Component {
  if (ctx.isError) {
    const text = getFirstTextContent(result);
    const lines = outputLines(text).filter((l: string) => l.trim().length > 0);
    if (!options.expanded) {
      return makeText(ctx.lastComponent, errorLabel(theme) + expandHint(theme));
    }
    const styled = lines.map((l: string) => applyColor(theme, CONFIG.tools.general.outputColor, l));
    return makeText(ctx.lastComponent, errorLabel(theme) + formatExpandedLines(styled, "tail", theme));
  }

  const editCount = (ctx.state.editCount as number | undefined) ?? 0;
  const count = editCount > 0 ? { label: `edit${editCount > 1 ? "s" : ""}`, value: editCount } : undefined;

  if (options.expanded && result.details?.diff) {
    const diffLines = renderDiff(result.details.diff).split("\n");
    return makeText(ctx.lastComponent, doneLabel(theme, count) + formatExpandedLines(diffLines, "head-tail", theme));
  }

  return makeText(ctx.lastComponent, doneLabel(theme, count));
}

// --- Write tool ---

export function renderWriteCall(args: any, theme: Theme, ctx: any): Component {
  const path = shortenPath(args.path ?? "", ctx.cwd ?? process.cwd());
  const content = args.content ?? "";
  ctx.state.lineCount = content.split("\n").length;

  const summary = applyColor(theme, CONFIG.tools.general.summaryColor, path);
  if (ctx.isPartial) {
    const frame = ensureSpinner(ctx);
    return makeText(ctx.lastComponent, toolHeader("Write", summary, theme, spinnerDot(theme, frame), undefined, BASE_TITLE_COLOR) + "\n" + renderPartial(theme));
  }
  clearSpinner(ctx);
  return makeText(ctx.lastComponent, toolHeader("Write", summary, theme, undefined, ctx.isError, BASE_TITLE_COLOR));
}

export function renderWriteResult(result: any, options: { expanded: boolean; isPartial: boolean }, theme: Theme, ctx: any): Component {
  if (ctx.isError) {
    const text = getFirstTextContent(result);
    const lines = outputLines(text).filter((l: string) => l.trim().length > 0);
    if (!options.expanded) {
      return makeText(ctx.lastComponent, errorLabel(theme) + expandHint(theme));
    }
    const styled = lines.map((l: string) => applyColor(theme, CONFIG.tools.general.outputColor, l));
    return makeText(ctx.lastComponent, errorLabel(theme) + formatExpandedLines(styled, "tail", theme));
  }

  const lineCount = (ctx.state.lineCount as number | undefined) ?? 0;
  const count = lineCount > 0 ? { label: `line${lineCount > 1 ? "s" : ""}`, value: lineCount } : undefined;
  return makeText(ctx.lastComponent, doneLabel(theme, count));
}

// --- Ls tool ---

export function renderLsCall(args: any, theme: Theme, ctx: any): Component {
  const path = shortenPath(args.path ?? ".", ctx.cwd ?? process.cwd());
  const summary = applyColor(theme, CONFIG.tools.general.summaryColor, path);
  if (ctx.isPartial) {
    const frame = ensureSpinner(ctx);
    return makeText(ctx.lastComponent, toolHeader("ls", summary, theme, spinnerDot(theme, frame), undefined, BASE_TITLE_COLOR) + "\n" + renderPartial(theme));
  }
  clearSpinner(ctx);
  return makeText(ctx.lastComponent, toolHeader("ls", summary, theme, undefined, ctx.isError, BASE_TITLE_COLOR));
}

export function renderLsResult(result: any, options: { expanded: boolean; isPartial: boolean }, theme: Theme, ctx: any): Component {
  const text = getFirstTextContent(result);
  const items = outputLines(text).filter((l: string) => l.trim().length > 0);

  if (ctx.isError) {
    if (!options.expanded) {
      return makeText(ctx.lastComponent, errorLabel(theme) + expandHint(theme));
    }
    const styled = items.map((l: string) => applyColor(theme, CONFIG.tools.general.outputColor, l));
    return makeText(ctx.lastComponent, errorLabel(theme) + formatExpandedLines(styled, "tail", theme));
  }

  const itemCount = text === "(empty directory)" ? 0 : items.length;
  const count = itemCount > 0 ? { label: "entries", value: itemCount } : undefined;

  if (!options.expanded) {
    return makeText(ctx.lastComponent, doneLabel(theme, count) + (itemCount > 0 ? expandHint(theme) : ""));
  }

  const styled = items.map((item: string) => {
    const isDir = item.endsWith("/");
    return isDir
      ? applyColor(theme, "accent", theme.bold(item))
      : applyColor(theme, CONFIG.tools.general.outputColor, item);
  });
  return makeText(ctx.lastComponent, doneLabel(theme, count) + formatExpandedLines(styled, "head", theme));
}