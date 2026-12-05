/**
 * auto-session-name — name each Pi session from the conversation, omp-style.
 *
 * Primary: a `name_session` tool the model can call, with a system-prompt
 * guideline telling it to do so on the first turn with a short hyphenated
 * label of the task (e.g. fix-login-redirect).
 *
 * Fallback: if the model finishes its first reply without naming the session,
 * derive the label from the first user message. So a tab is never labelled
 * `project:branch`; it always reflects the task in the conversation.
 *
 * Pi reports the name over the Program Status Protocol (OSC 7501), and the Rex
 * listener (~/.config/rex/pi-name-tabs.lua) copies it onto the tab label.
 */

import { Type } from "typebox";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const MAX_WORDS = 4;

/** Turn free text into a short hyphenated label, e.g. "fix the login redirect" -> "fix-the-login-redirect". */
function slugify(text: string): string | undefined {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 0)
    .slice(0, MAX_WORDS);
  if (words.length === 0) return undefined;
  return words.join("-");
}

/** Extract plain text from an AgentMessage's content (string or content blocks). */
function messageText(content: unknown): string | undefined {
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    const parts = content
      .map((b) => {
        if (b && typeof b === "object" && "text" in b) {
          const t = b.text;
          return typeof t === "string" ? t : "";
        }
        return "";
      })
      .filter(Boolean);
    return parts.join(" ").trim() || undefined;
  }
  return undefined;
}

export default function autoSessionNameExtension(pi: ExtensionAPI) {
  let firstUserText: string | undefined;
  let titled = false;

  const captureFirstUserMessage = (msg: { role?: string; content?: unknown } | undefined) => {
    if (titled || firstUserText) return;
    if (msg?.role !== "user") return;
    const text = messageText(msg.content);
    if (text) firstUserText = text;
  };

  // Capture the user's first message, whatever surface delivers it.
  pi.on("message_start", (ev) => captureFirstUserMessage(ev.message));

  // After the first assistant reply, fall back to a label from that message
  // if the model did not call name_session.
  pi.on("message_end", (ev) => {
    if (titled) return;
    if (ev.message?.role !== "assistant") return;
    titled = true;
    if (!pi.getSessionName() && firstUserText) {
      const label = slugify(firstUserText);
      if (label) pi.setSessionName(label);
    }
  });

  pi.registerTool({
    name: "name_session",
    label: "Name Session",
    description:
      "Set the session's display name to a short label describing the task, so Rex tabs and Pi's session list show what this session is for.",
    promptSnippet: "Set a short task-based session name on the first turn.",
    promptGuidelines: [
      "At the start of a session, once you understand the task, call name_session with a short descriptive label: 2-4 lowercase words joined by hyphens, e.g. fix-login-redirect or rename-rex-tabs. Call it once, early, before the main work.",
      "Base the name on the task, never the directory or git branch. Avoid generic labels such as work or session. Skip the call if the user is just chatting with no task.",
    ],
    parameters: Type.Object({
      name: Type.String({
        description: "Short hyphenated label of the task, e.g. fix-login-redirect.",
      }),
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, _ctx) {
      pi.setSessionName(params.name);
      return {
        content: [{ type: "text" as const, text: `Session named "${params.name}".` }],
      };
    },
  });
}
