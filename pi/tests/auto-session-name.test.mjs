import assert from "node:assert/strict";
import test from "node:test";

const init = (await import("../extensions/auto-session-name/index.ts")).default;

function textOf(content) {
	if (typeof content === "string") return content;
	return (content ?? [])
		.filter((b) => b?.type === "text")
		.map((b) => b.text)
		.join("\n");
}

function createHarness() {
	let clock = 0;
	let name;
	let id = 1;
	let entries = [];
	const requests = [];
	const responses = [];
	const events = {};
	const commands = {};
	const bus = {};
	const ctx = {
		mode: "tui",
		hasUI: false,
		cwd: "/tmp/project",
		thinkingLevel: "low",
		sessionManager: {
			getSessionId: () => id,
			getEntries: () => entries,
			buildContextEntries: () => entries,
			getBranch: () => entries,
		},
		getSystemPrompt: () => "SYSTEM PROMPT",
		isIdle: () => true,
		model: { provider: "test", id: "model", api: "openai-completions" },
		modelRegistry: {
			hasConfiguredAuth: () => true,
			streamSimple(model, context, options) {
				requests.push({ model, context, options });
				const next = responses.shift();
				return {
					result: async () => {
						if (!next) return { role: "assistant", stopReason: "error", content: [], timestamp: ++clock };
						if (typeof next === "function") return next();
						if (next && typeof next.then === "function") return next;
						return {
							role: "assistant",
							stopReason: "stop",
							content: [{ type: "text", text: next }],
							timestamp: ++clock,
						};
					},
				};
			},
		},
	};
	const pi = {
		on: (key, handler) => {
			events[key] = handler;
		},
		registerCommand: (key, value) => {
			commands[key] = value;
		},
		events: {
			on: (key, handler) => {
				(bus[key] ??= []).push(handler);
				return () => {};
			},
			emit: (key, payload) => {
				for (const handler of bus[key] ?? []) handler(payload);
			},
		},
		getSessionName: () => name,
		setSessionName: (next) => {
			name = next;
			entries.push({ type: "session_info", id: `s${++clock}`, timestamp: new Date().toISOString(), name: next });
			events.session_info_changed?.({ name: next }, ctx);
		},
		appendEntry: (customType, data) => {
			entries.push({ type: "custom", id: `c${++clock}`, customType, data, timestamp: new Date().toISOString() });
		},
	};
	init(pi);

	const flush = async () => {
		for (let i = 0; i < 12; i++) await new Promise((resolve) => setImmediate(resolve));
	};

	const start = (initialName) => {
		if (initialName) {
			name = initialName;
			entries.push({ type: "session_info", id: `init`, timestamp: new Date().toISOString(), name: initialName });
		}
		events.session_start({ reason: "startup" }, ctx);
	};

	const ask = async (prompt, reply = "Assistant reply.") => {
		const userMessage = {
			role: "user",
			content: [{ type: "text", text: prompt }],
			timestamp: ++clock,
		};
		entries.push({ type: "message", id: `u${clock}`, parentId: null, timestamp: new Date().toISOString(), message: userMessage });
		events.message_end({ message: userMessage }, ctx);
		const streaming = { ...userMessage, role: "assistant", content: [] };
		events.message_update({ message: streaming, assistantMessageEvent: { type: "text_start" } }, ctx);
		const assistantMessage = {
			role: "assistant",
			stopReason: "stop",
			content: [{ type: "text", text: reply }],
			timestamp: ++clock,
		};
		entries.push({
			type: "message",
			id: `a${clock}`,
			parentId: null,
			timestamp: new Date().toISOString(),
			message: assistantMessage,
		});
		events.message_end({ message: assistantMessage }, ctx);
		await flush();
	};

	return {
		ctx,
		events,
		commands,
		requests,
		responses,
		start,
		ask,
		flush,
		getName: () => name,
		getEntries: () => entries,
		resetEntries: () => {
			entries = [];
		},
		setSessionId: (next) => {
			id = next;
		},
		renameManual: (label) => pi.setSessionName(label),
		recapIdle: (payload) => pi.events.emit("recap:idle", payload),
	};
}

test("first substantive message uses the oh-my-pi fork prompt and card reply", async () => {
	const h = createHarness();
	h.start();
	h.responses.push(`<title emoji="🧪" code="RETRY">Fix retry queue dropping jobs</title>`);
	await h.ask("the retry queue drops jobs when redis restarts, can u look");

	assert.equal(h.getName(), "🧪 RETRY: Fix retry queue dropping jobs");
	assert.equal(h.requests.length, 1);
	const { context, options } = h.requests[0];
	assert.equal(context.systemPrompt, "SYSTEM PROMPT");
	assert.equal(options.disableContinuation, true);
	assert.equal(options.reasoning, "low");
	assert.equal(options.sessionId, 1);
	const last = context.messages.at(-1);
	assert.equal(last.role, "user");
	const lastText = textOf(last.content);
	assert.match(lastText, /Ephemeral side-channel turn/);
	assert.match(lastText, /<title-request>/);
	assert.match(lastText, /Session UI request, not from the user/);
	const conversationText = context.messages.slice(0, -1).map((m) => textOf(m.content)).join("\n");
	assert.match(conversationText, /retry queue drops jobs/);
	assert.ok(h.getEntries().some((e) => e.type === "custom" && e.data?.owned === h.getName()));
});

test("greetings defer tilting until the reply has enough words, then title from chat context", async () => {
	const h = createHarness();
	h.start();
	const longReply =
		"The extension currently reads the session entries and builds a short list of recent user and assistant turns. " +
		"It then trims each message, keeps the newest six turns, and also preserves the opening request and latest user " +
		"request as anchors so that a long tool loop still names the session goal instead of the current micro-step. " +
		"Once the accumulated assistant text reaches forty words, the deferred title request runs and asks the title model " +
		"to name the session, after which a card request adds the emoji and short code.";
	h.responses.push(`<title>Investigate cache misses</title>`, `<title>🔍 CACHE</title>`);
	await h.ask("hello", longReply);
	await h.flush();

	assert.equal(h.requests.length, 2);
	assert.equal(h.getName(), "🔍 CACHE: Investigate cache misses");
	const firstUser = textOf(h.requests[0].context.messages[0].content);
	assert.match(firstUser, /^<chat>/);
	assert.match(firstUser, /<user>\nhello\n<\/user>/);
	assert.match(firstUser, /<assistant>/);
});

test("fork declines, title model falls back, casing is reconciled, and a card is requested", async () => {
	const h = createHarness();
	h.start();
	h.responses.push(
		`<title/>`,
		`<title>Fix Cnpg failover</title>`,
		`<title>🛠 CNPG</title>`,
	);
	await h.ask("fix the CNPG failover");
	await h.flush();

	assert.equal(h.getName(), "🛠️ CNPG: Fix CNPG failover");
	assert.equal(h.requests.length, 3);
	const titleRequest = h.requests[1];
	assert.match(titleRequest.context.systemPrompt, /^You are a title function for a coding agent/);
	assert.equal(textOf(titleRequest.context.messages[0].content), "<user>\nfix the CNPG failover\n</user>");
	assert.equal(titleRequest.options.reasoning, "off");
	assert.equal(titleRequest.options.maxTokens, 1024);
	assert.equal(titleRequest.options.temperature, 0);
	const cardRequest = h.requests[2];
	assert.match(cardRequest.context.systemPrompt, /^You head coding-agent session titles with a small card/);
	assert.match(cardRequest.context.systemPrompt, /Output only the title wrapped in `<title>` and `<\/title>` tags/);
	assert.equal(textOf(cardRequest.context.messages[0].content), "<user>\nFix CNPG failover\n</user>");
});

test("a copy of a prompt example is rejected and deferred chat context names the session", async () => {
	const h = createHarness();
	h.start();
	const longReply = Array.from({ length: 45 }, (_, i) => `word${i}`).join(" ");
	h.responses.push(
		`<title/>`,
		`<title>Fix retry queue dropping jobs</title>`,
		`<title>Investigate alert noise</title>`,
		`<title>🔔 ALERT</title>`,
	);
	await h.ask("please look at this alert noise", longReply);
	await h.flush();

	assert.equal(h.getName(), "🔔 ALERT: Investigate alert noise");
	assert.equal(h.requests.length, 4);
	assert.match(textOf(h.requests[2].context.messages[0].content), /^<chat>/);
});

test("manual rename cancels an in-flight fork and cannot be overwritten", async () => {
	const h = createHarness();
	h.start();
	let resolveFork;
	const pending = new Promise((resolve) => {
		resolveFork = resolve;
	});
	h.responses.push(pending);
	const userMessage = { role: "user", content: [{ type: "text", text: "build a new dashboard" }], timestamp: 100 };
	h.getEntries().push({ type: "message", id: "u", parentId: null, timestamp: new Date().toISOString(), message: userMessage });
	h.events.message_end({ message: userMessage }, h.ctx);
	h.events.message_update(
		{ message: { ...userMessage, role: "assistant", content: [] }, assistantMessageEvent: { type: "text_start" } },
		h.ctx,
	);
	const assistantMessage = {
		role: "assistant",
		stopReason: "stop",
		content: [{ type: "text", text: "Working on it." }],
		timestamp: 101,
	};
	h.getEntries().push({
		type: "message",
		id: "a",
		parentId: null,
		timestamp: new Date().toISOString(),
		message: assistantMessage,
	});
	h.events.message_end({ message: assistantMessage }, h.ctx);
	await h.flush();
	assert.equal(h.requests.length, 1);

	h.renameManual("Personal");
	resolveFork(`<title emoji="📊" code="DASH">Build dashboard</title>`);
	await h.flush();

	assert.equal(h.getName(), "Personal");
	assert.equal(h.requests.length, 1);
});

test("/retitle regenerates a manually named session and keeps its card", async () => {
	const h = createHarness();
	h.start("🧪 OLD: Old title");
	h.responses.push(`<title>New dashboard plan</title>`);
	await h.ask("build the dashboard metrics page");
	assert.equal(h.getName(), "🧪 OLD: Old title");

	h.responses.length = 0;
	h.responses.push(`<title>Review dashboard metrics</title>`);
	await h.commands.retitle.handler("", h.ctx);
	await h.flush();
	assert.equal(h.getName(), "🧪 OLD: Review dashboard metrics");
});

test("recap idle event re-evaluates an auto title against the recent turns", async () => {
	const h = createHarness();
	h.start();
	h.responses.push(`<title emoji="🧪" code="RETRY">Fix retry queue dropping jobs</title>`);
	await h.ask("the retry queue drops jobs when redis restarts, can u look");
	assert.equal(h.getName(), "🧪 RETRY: Fix retry queue dropping jobs");
	const requestsBefore = h.requests.length;

	h.responses.push(`<title emoji="🔐" code="OAUTH">Migrate auth to OAuth</title>`);
	h.recapIdle({
		sessionId: 1,
		conversation: "[User]: now migrate the auth service to OAuth\n[Assistant]: Started the OAuth migration.",
	});
	await h.flush();

	assert.equal(h.getName(), "🔐 OAUTH: Migrate auth to OAuth");
	assert.equal(h.requests.length, requestsBefore + 1);
	const request = h.requests.at(-1);
	assert.match(request.context.systemPrompt, /^You maintain the card title of a coding-agent session/);
	const userText = textOf(request.context.messages[0].content);
	assert.match(userText, /Current title: 🧪 RETRY: Fix retry queue dropping jobs/);
	assert.match(userText, /Opening request: the retry queue drops jobs/);
	assert.match(userText, /<conversation>/);
	assert.equal(request.options.reasoning, "off");
	assert.equal(request.options.temperature, 0);
});

test("idle refresh keeps the title on <title/> and skips an unchanged window", async () => {
	const h = createHarness();
	h.start();
	h.responses.push(`<title emoji="🧪" code="RETRY">Fix retry queue dropping jobs</title>`);
	await h.ask("the retry queue drops jobs when redis restarts, can u look");
	assert.equal(h.getName(), "🧪 RETRY: Fix retry queue dropping jobs");
	const before = h.requests.length;

	h.responses.push("<title/>");
	const conversation = "[User]: test the retry queue\n[Assistant]: Added a test.";
	h.recapIdle({ sessionId: 1, conversation });
	await h.flush();
	assert.equal(h.getName(), "🧪 RETRY: Fix retry queue dropping jobs");
	assert.equal(h.requests.length, before + 1);

	h.recapIdle({ sessionId: 1, conversation });
	await h.flush();
	assert.equal(h.requests.length, before + 1);
});

test("idle refresh leaves manual titles alone", async () => {
	const h = createHarness();
	h.start("Personal");
	const before = h.requests.length;
	h.recapIdle({ sessionId: 1, conversation: "[User]: build a new dashboard" });
	await h.flush();
	assert.equal(h.getName(), "Personal");
	assert.equal(h.requests.length, before);
});
