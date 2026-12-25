import { type Message, uuidv7 } from "@earendil-works/pi-ai";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import type { WrappedStats } from "./types.js";

export interface AiSummaryState {
  status: "idle" | "loading" | "ready" | "error" | "unavailable";
  text?: string;
  error?: string;
  modelName?: string;
}

const SYSTEM_PROMPT = `You write a crisp, personal "Year in Review" card for a software engineer based on their Pi coding agent session statistics.
Style: sharp, grounded, lightly celebratory, zero cringe or buzzwords, no emojis, no markdown headings or bullet asterisks.
Structure your response into exactly 3 short paragraphs (total under 130 words):
1. A 2-sentence headline portrait of what they actually built and focused on this year (reference their top projects and session themes concretely).
2. A 2-sentence observation about their coding rhythm, tooling habits, and model usage (peak hours, streaks, cache/tool/thinking style).
3. One memorable closing line naming their engineering superpower going into next year.`;

function fmtTokens(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function fmtDuration(ms: number): string {
  const totalMin = Math.round(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function buildSummaryPrompt(stats: WrappedStats): string {
  const topModels = stats.topModels.slice(0, 4).map((m) => `${m.name} (${m.count} turns, ${fmtTokens(m.tokens)})`).join("; ");
  const topProjects = stats.topProjects.slice(0, 5).map((p) => `${p.name} (${p.sessions} sessions, ${fmtTokens(p.tokens)})`).join("; ");
  const topTools = stats.topTools.slice(0, 6).map((t) => `${t.name} (${t.calls})`).join(", ");
  const peakHour = `${String(stats.peakHour).padStart(2, "0")}:00`;
  const titles = stats.recentTitles.slice(0, 20).map((t) => `- ${t}`).join("\n");

  return [
    `Period: ${stats.scopeLabel} (${stats.firstDate ?? "?"} to ${stats.lastDate ?? "?"})`,
    `Sessions: ${stats.sessions} across ${stats.activeDays} active days (longest streak: ${stats.longestStreak} days)`,
    `Turns: ${stats.assistantTurns} assistant turns, ${stats.userMessages} user prompts, ${stats.compactions} compactions`,
    `Tokens: ${fmtTokens(stats.totalTokens)} total (${fmtTokens(stats.outputTokens)} output, ${stats.cacheHitRate.toFixed(1)}% cache hit rate)`,
    `Estimated active time: ${fmtDuration(stats.activeMs)}`,
    `Peak coding hour (local): ${peakHour}`,
    `Peak day: ${stats.peakDay ? `${stats.peakDay.date} (${stats.peakDay.sessions} sessions, ${fmtTokens(stats.peakDay.tokens)})` : "n/a"}`,
    `Marathon session: ${stats.marathonSession ? `${stats.marathonSession.title} in ${stats.marathonSession.project} (${stats.marathonSession.turns} turns, ${fmtTokens(stats.marathonSession.tokens)})` : "n/a"}`,
    `Top models: ${topModels || "none"}`,
    `Top projects: ${topProjects || "none"}`,
    `Top tools: ${topTools || "none"} (success rate ${stats.toolSuccessRate.toFixed(1)}%)`,
    `Derived archetype: ${stats.archetype.title} — ${stats.archetype.tagline}`,
    titles ? `\nNotable session titles:\n${titles}` : "",
  ].filter(Boolean).join("\n");
}

export async function generateAiSummary(
  ctx: ExtensionCommandContext,
  stats: WrappedStats,
  signal: AbortSignal,
): Promise<{ text: string; modelName: string }> {
  const model = ctx.model;
  if (!model || !ctx.modelRegistry.hasConfiguredAuth(model)) {
    throw new Error("No authenticated model active. Select a model with /model to generate an AI summary.");
  }

  const prompt: Message = {
    role: "user",
    content: [{ type: "text", text: buildSummaryPrompt(stats) }],
    timestamp: Date.now(),
  };

  const response = await ctx.modelRegistry.complete(
    model,
    { systemPrompt: SYSTEM_PROMPT, messages: [prompt] },
    { signal, cacheRetention: "none", sessionId: uuidv7() },
  );

  if (signal.aborted || response.stopReason === "aborted") {
    throw new Error("Aborted");
  }

  const text = response.content
    .filter((part): part is { type: "text"; text: string } => part.type === "text")
    .map((part) => part.text)
    .join("\n")
    .trim();

  if (!text) {
    throw new Error("Model returned an empty summary.");
  }

  return { text, modelName: model.name || model.id };
}
