/**
 * auto-session-name — name each Pi session from the conversation, omp-style.
 *
 * Mirrors omp's title-generator: on the first user message, make a small
 * dedicated LLM call to the configured provider to produce a short hyphenated
 * label of the task (e.g. fix-login-redirect), then set the session name.
 *
 * Falls back to a slug of the first user message if the model call fails, so a
 * tab is never labelled `project:branch` and always reflects the conversation.
 *
 * Pi reports the name over the Program Status Protocol (OSC 7501), and the Rex
 * listener (~/.config/rex/pi-name-tabs.lua) copies it onto the tab label.
 */

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const MAX_WORDS = 4;
const TITLE_MAX_TOKENS = 80;
const TITLE_TIMEOUT_MS = 30_000;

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

/** One-shot title via the provider's OpenAI-compatible chat completions endpoint. */
async function generateTitle(firstUserText: string): Promise<string | undefined> {
  const cfg = readProviderConfig();
  if (!cfg || cfg.api !== "openai-completions") return undefined; // OpenAI-compat providers only for now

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
              "Reply with exactly 2-4 lowercase words joined by hyphens naming the task, e.g. fix-login-redirect. No explanation, no punctuation, no period.",
          },
          { role: "user", content: firstUserText },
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
    const cleaned = content
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .replace(/-{2,}/g, "");
    return cleaned || undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

export default function autoSessionNameExtension(pi: ExtensionAPI) {
  let titled = false;

  pi.on("message_start", (ev) => {
    if (titled || pi.getSessionName()) return;
    if (ev.message?.role !== "user") return;
    const text = messageText(ev.message.content);
    if (!text) return;
    titled = true;
    void (async () => {
      const label = (await generateTitle(text)) ?? slugify(text);
      if (label) pi.setSessionName(label);
    })();
  });
}
