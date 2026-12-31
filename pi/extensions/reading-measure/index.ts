/**
 * reading-measure — keep Pi's transcript in a centered reading column, like eko.
 *
 * Pi lays the transcript out across the full terminal width, which is hard to
 * read on a wide terminal. Eko caps its feed at 92 columns of prose and centers
 * it with equal gutters. This extension applies that frame to Pi's transcript:
 * the document container renders at a 94-cell column (92 cells of text plus
 * Pi's 1-cell `outputPad` on each side), offset by half the spare width. The
 * editor and footer stay full width, matching eko's prompt box and footer.
 *
 * Pi has no setting for a transcript measure and its bundled TUI does not
 * expose the document container publicly. We capture the live TUI from a
 * throwaway widget factory, locate the transcript document in the active
 * layout, and wrap that container's render() and handleMouse() once. The
 * document container survives renderer mode switches and extension reloads.
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

/** Eko's prose measure, in terminal cells. */
export const READING_MEASURE = 92;
/** Reserve 1 cell on each side for Pi's `outputPad: 1` inside the column. */
const COLUMN_PAD = 2;
/** Full document width: 92 cells of prose + 2 cells of Pi output padding. */
export const MAX_COLUMN_WIDTH = READING_MEASURE + COLUMN_PAD;
const MIN_COLUMN_WIDTH = 12;
/** Kept from eko: feed has 4 cells reserved on the right of the frame. */
const FRAME_RESERVE = 4;
const LEFT_PAD_MAX = 512;

export interface ReadingLayout {
  column: number;
  leftPad: number;
}

/** Mirrors eko's `readingLayout(width)`, sized for Pi's padded document box. */
export function readingLayout(width: number): ReadingLayout {
  const safeWidth = Math.max(1, Math.floor(width));
  const column = Math.min(
    safeWidth,
    Math.max(MIN_COLUMN_WIDTH, Math.min(safeWidth - FRAME_RESERVE, MAX_COLUMN_WIDTH)),
  );
  const spare = Math.max(0, safeWidth - FRAME_RESERVE - column);
  const leftPad = Math.min(LEFT_PAD_MAX, Math.floor(spare * 0.5));
  return { column, leftPad };
}

// Pi 1.12 keeps isImageLine internal. Multi-row images can start with cursor movement.
function isImageLine(line: string): boolean {
  return line.includes("\x1b_G") || line.includes("\x1b]1337;File=");
}

interface TranscriptDocument {
  render(width: number): string[];
  handleMouse?: (event: MouseEvent) => unknown;
  invalidate?: () => void;
  __readingMeasure?: boolean;
}

interface MouseEvent {
  x: number;
  width: number;
  [key: string]: unknown;
}

/**
 * Wrap a transcript container so it lays out at the centered reading column.
 * Idempotent: the same container keeps one wrapper across reloads.
 */
export function applyReadingMeasure(doc: TranscriptDocument | undefined): boolean {
  if (!doc || typeof doc.render !== "function" || doc.__readingMeasure) return false;

  const originalRender = doc.render.bind(doc);
  let cachedWidth = -1;
  let cachedSource: string[] | undefined;
  let cachedLines: string[] | undefined;

  doc.render = (width: number) => {
    const fullWidth = Math.max(1, Math.floor(width));
    const { column, leftPad } = readingLayout(fullWidth);
    const source = originalRender(column);
    if (cachedWidth === fullWidth && cachedSource === source && cachedLines) {
      return cachedLines;
    }

    let lines = source;
    if (leftPad > 0) {
      const gutter = " ".repeat(leftPad);
      lines = source.map((line) =>
        line.length === 0 || isImageLine(line) ? line : gutter + line,
      );
    }
    cachedWidth = fullWidth;
    cachedSource = source;
    cachedLines = lines;
    return lines;
  };

  if (typeof doc.handleMouse === "function") {
    const originalHandleMouse = doc.handleMouse.bind(doc);
    doc.handleMouse = (event: MouseEvent) => {
      const fullWidth = Math.max(1, Math.floor(event.width));
      const { column, leftPad } = readingLayout(fullWidth);
      const x = event.x - leftPad;
      if (x < 0 || x >= column) return undefined;
      return originalHandleMouse({ ...event, x, width: column });
    };
  }

  doc.__readingMeasure = true;
  return true;
}

interface TranscriptScrollView {
  primary?: boolean;
  child?: TranscriptDocument;
}

interface TuiLike {
  layoutRoot?: { entries?: Array<{ component?: TranscriptScrollView }>; children?: TranscriptScrollView[] };
  children?: Array<TranscriptDocument | undefined>;
}

/** Locate Pi's transcript document in fullscreen or regular mode. */
export function findTranscriptDocument(tui: TuiLike | undefined): TranscriptDocument | undefined {
  const root = tui?.layoutRoot;
  if (root) {
    const entries = root.entries?.map((entry) => entry.component) ?? root.children ?? [];
    const transcript = entries.find((component) => component?.primary === true && component.child);
    if (transcript?.child) return transcript.child;
  }
  // Regular mode mounts [documentContainer, pendingMessages, status, widgets, editor, widgets, footer].
  return tui?.children?.[0];
}

export default function readingMeasure(pi: ExtensionAPI) {
  pi.on("session_start", (_event: unknown, ctx: ExtensionContext) => {
    if (!ctx.hasUI) return;

    let tui: TuiLike | undefined;
    const key = "reading-measure-capture";
    try {
      ctx.ui.setWidget(key, (captured: TuiLike) => {
        tui = captured;
        return {
          render: () => [],
          invalidate: () => {},
          handleInput: () => {},
        };
      });
      ctx.ui.setWidget(key, undefined);
    } catch {
      return;
    }

    applyReadingMeasure(findTranscriptDocument(tui));
  });
}
