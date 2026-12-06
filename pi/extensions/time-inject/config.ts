/**
 * Config for the time-inject extension.
 *
 * Reads user overrides from `~/.pi/agent/configs/time-inject.json` (the path
 * every @caliper/pi extension reads its config from; `pi/setup.sh` symlinks
 * `pi/configs/*.json` there on a fresh machine). Any missing field falls back
 * to DEFAULT_CONFIG, so the extension works with no config file at all.
 */

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { StampLanguage } from "./lib/inject-stamp.js";

export const DEFAULT_CONFIG = {
	/** Stamp wording: "en" (English, default) or "zh" (original Chinese wording). */
	language: "en" as StampLanguage,
	/**
	 * Off by default. When true, additionally append a fresh "current time"
	 * line to the SYSTEM PROMPT via `before_agent_start`.
	 *
	 * Trade-off: the reference deliberately avoids the system prompt because a
	 * per-turn stamp there breaks DeepSeek-style prefix caches — the ENTIRE
	 * history is re-billed at full price every turn (~10x input cost at large
	 * ctx). Enable only if you accept that cost (e.g. no caching provider, or a
	 * model with no built-in clock and you want "now" pinned in the prompt).
	 */
	injectSystemPrompt: false,
};

interface TimeInjectUserConfig {
	language?: StampLanguage;
	injectSystemPrompt?: boolean;
}

function agentDir(): string {
	return process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
}

const CONFIG_PATH = join(agentDir(), "configs", "time-inject.json");

function loadUserConfig(): TimeInjectUserConfig {
	try {
		const raw = readFileSync(CONFIG_PATH, "utf8");
		return JSON.parse(raw) as TimeInjectUserConfig;
	} catch {
		return {};
	}
}

const userConfig = loadUserConfig();

export const CONFIG = {
	language: userConfig.language ?? DEFAULT_CONFIG.language,
	injectSystemPrompt: userConfig.injectSystemPrompt ?? DEFAULT_CONFIG.injectSystemPrompt,
};
