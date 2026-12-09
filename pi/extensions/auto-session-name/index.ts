/**
 * auto-session-name — name each Pi session from the conversation, omp-style.
 *
 * On the first user message it makes a small dedicated LLM call to the
 * configured provider to produce a short hyphenated task label (e.g.
 * fix-login-redirect) and sets the session name.
 *
 * On later substantive user messages it asks the model to look at the current
 * session title + the latest message and decide: same task (keep the title) or
 * task changed (emit a new label). So the tab renames as the work pivots, but
 * does not churn on ordinary follow-ups.
 *
 * Falls back to a slug of the first user message if the model call fails, so a
 * tab is never labelled `project:branch`.
 *
 * Pi reports the name over the Program Status Protocol (OSC 7501), and the Rex
 * listener (~/.config/rex/pi-name-tabs.lua) copies it onto the tab label.
 *
 * Terminal title: Pi builds its own window/tab title as `${APP_TITLE} - <name> - <cwd>`
 * where APP_TITLE defaults to the π glyph. This extension also overrides the
 * terminal title on session start and on every rename, dropping the π prefix so
 * it reads `<session> - <cwd>` (or just `<cwd>` before a name is set). Pure
 * cosmetic; the session name itself never contains the π.
 */

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const MAX_WORDS = 4;
const TITLE_MAX_TOKENS = 80;
const TITLE_TIMEOUT_MS = 30_000;
const SUBSTANTIVE_MIN_WORDS = 3;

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

function wordCount(text: string): number {
  const matches = text.match(/\S+/g);
  return matches ? matches.length : 0;
}

/** Normalize a model reply to a canonical hyphenated label. */
function normalizeLabel(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "");
}

/** Only rename when the new label shares few words with the current one, so a
 * same-task reword (e.g. fix-login-redirect -> fix-login-error-handling) does
 * not churn the tab, while a real pivot (setup-ci-pipeline) does. */
function shouldRename(current: string | undefined, next: string): boolean {
  if (!current) return true;
  if (current === next) return false;
  const set = (label: string) => new Set(label.split("-").filter(Boolean));
  const a = set(current);
  const b = set(next);
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  const ratio = shared / Math.max(a.size, b.size);
  return ratio < 0.5;
}

interface ProviderConfig {
  baseUrl: string;
  apiKey: string | undefined;
  model: string;
  api: string;
}

/** Read the configured provider from pi's agent dir (models.json + settings.json). */
function readProviderConfig(): ProviderConfig | undefined {
  const agentDir = process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
  let models: { providers?: Record<string, { baseUrl?: string; apiKey?: string; api?: string }> };
  let settings: { defaultProvider?: string; defaultModel?: string };
  try {
    models = JSON.parse(readFileSync(join(agentDir, "models.json"), "utf8"));
  } catch {
    return undefined;
  }
  try {
    settings = JSON.parse(readFileSync(join(agentDir, "settings.json"), "utf8"));
  } catch {
    settings = {};
  }
  const provider = settings.defaultProvider;
  const p = provider ? models.providers?.[provider] : undefined;
  if (!p?.baseUrl || !settings.defaultModel) return undefined;
  return {
    baseUrl: p.baseUrl.replace(/\/+$/, ""),
    apiKey: p.apiKey,
    model: settings.defaultModel,
    api: p.api || "openai-completions",
  };
}

/**
 * One-shot title via the provider's OpenAI-compatible chat completions endpoint.
 * `currentName`, when present, lets the model keep the title if the task is
 * unchanged and emit a new label if it has pivoted.
 */
async function generateTitle(
  userText: string,
  currentName: string | undefined,
): Promise<string | undefined> {
  const cfg = readProviderConfig();
  if (!cfg || cfg.api !== "openai-completions") return undefined; // OpenAI-compat providers only for now

  const hasCurrent = typeof currentName === "string" && currentName.length > 0;
  const userContent = hasCurrent
    ? `Current session title: "${currentName}"\nLatest user message: "${userText}"`
    : `Latest user message: "${userText}"`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TITLE_TIMEOUT_MS);
  try {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: cfg.model,
        messages: [
          {
            role: "system",
            content:
              "You generate short session-title labels for a coding agent. The label is 2-4 lowercase words joined by hyphens naming the task, e.g. fix-login-redirect. Reply with only the label, nothing else. If a current session title is given and the task has not changed, reply with exactly that current title.",
          },
          { role: "user", content: userContent },
        ],
        max_tokens: TITLE_MAX_TOKENS,
        // vLLM: keep the reasoning model from burning the budget on thinking.
        chat_template_kwargs: { thinking: false },
      }),
      signal: controller.signal,
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== "string") return undefined;
    return normalizeLabel(content) || undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

export default function autoSessionNameExtension(pi: ExtensionAPI) {
  let hadFirst = false;

  /** Set the terminal/window title without Pi's "π" brand prefix. */
  function setCleanTitle(ctx: ExtensionContext): void {
    if (!ctx.hasUI) return;
    try {
      const session = pi.getSessionName();
      const cwd = basename(ctx.cwd);
      const title = session ? `${session} - ${cwd}` : cwd;
      // Defer one tick: Pi re-writes its own `π - <name> - <cwd>` title
      // synchronously on these same events, and we want ours to win.
      setTimeout(() => {
        try {
          ctx.ui.setTitle(title);
        } catch {
          /* noop */
        }
      }, 0);
    } catch {
      /* noop */
    }
  }

  // Pi prepends its brand glyph to the terminal title (`π - <session> - <cwd>`).
  // Re-apply a clean title when a session starts and whenever it is renamed.
  pi.on("session_start", (_event, ctx) => {
    setCleanTitle(ctx);
  });
  pi.on("session_info_changed", (_event, ctx) => {
    setCleanTitle(ctx);
  });

  pi.on("message_start", (ev) => {
    if (ev.message?.role !== "user") return;
    const text = messageText(ev.message.content);
    if (!text) return;

    const isFirst = !hadFirst;
    hadFirst = true;
    // skip terse acknowledgements ("yes", "ok", "continue") after the first message
    if (!isFirst && wordCount(text) < SUBSTANTIVE_MIN_WORDS) return;

    const current = pi.getSessionName();
    void (async () => {
      const label = await generateTitle(text, current);
      if (label) {
        if (shouldRename(current, label)) pi.setSessionName(label);
        return;
      }
      if (isFirst) {
        const slug = slugify(text);
        if (slug && slug !== current) pi.setSessionName(slug);
      }
    })();
  });
}
