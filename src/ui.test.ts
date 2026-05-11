import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";

interface FakeAnthropicApp {
	onhostcontextchanged?: () => void;
	ontoolresult?: (raw: unknown) => void;
	connect: () => Promise<void>;
	getHostContext: () => unknown;
	callServerTool: (params: {
		name: string;
		arguments: Record<string, unknown>;
	}) => Promise<unknown>;
	sendMessage: (params: unknown) => Promise<unknown>;
	requestDisplayMode: (params: { mode: string }) => Promise<{ mode: string }>;
}

let fakeApps: FakeAnthropicApp[] = [];
let appliedTheme: string | undefined;
let appliedVars: unknown;
let appliedFonts: string | undefined;
let nextHostContext: unknown = null;

mock.module("@modelcontextprotocol/ext-apps", () => ({
	App: class {
		onhostcontextchanged?: () => void;
		ontoolresult?: (raw: unknown) => void;
		constructor(_opts: { name: string; version: string }) {
			fakeApps.push(this as unknown as FakeAnthropicApp);
		}
		async connect() {}
		getHostContext() {
			return nextHostContext;
		}
		async callServerTool(_params: unknown) {
			return { content: [{ type: "text", text: '{"called":true}' }] };
		}
		async sendMessage(_params: unknown) {
			return {};
		}
		async requestDisplayMode(params: { mode: string }) {
			return { mode: params.mode };
		}
	},
	applyDocumentTheme: (theme: string) => {
		appliedTheme = theme;
	},
	applyHostStyleVariables: (vars: unknown) => {
		appliedVars = vars;
	},
	applyHostFonts: (fonts: string) => {
		appliedFonts = fonts;
	},
}));

const { Nanoapp, ToolResult } = await import("./ui.ts");

beforeEach(() => {
	fakeApps = [];
	appliedTheme = undefined;
	appliedVars = undefined;
	appliedFonts = undefined;
	nextHostContext = null;
	(globalThis as { window?: unknown }).window = undefined;
});

afterEach(() => {
	(globalThis as { window?: unknown }).window = undefined;
});

describe("ToolResult", () => {
	test("exposes content, structured, meta, isError", () => {
		const r = new ToolResult({
			content: [{ type: "text", text: "hi" }],
			structuredContent: { ok: true },
			_meta: { foo: "bar" },
			isError: true,
		});
		expect(r.content).toEqual([{ type: "text", text: "hi" }]);
		expect(r.structured).toEqual({ ok: true });
		expect(r.meta).toEqual({ foo: "bar" });
		expect(r.isError).toBe(true);
	});

	test("defaults isError to false and content to empty array", () => {
		const r = new ToolResult({});
		expect(r.isError).toBe(false);
		expect(r.content).toEqual([]);
	});

	test("text returns first text content block", () => {
		const r = new ToolResult({
			content: [
				{ type: "image", data: "x" },
				{ type: "text", text: "hello" },
			],
		});
		expect(r.text).toBe("hello");
	});

	test("json parses text once and caches", () => {
		const r = new ToolResult({
			content: [{ type: "text", text: '{"n":42}' }],
		});
		expect(r.json).toEqual({ n: 42 });
		expect(r.json).toEqual({ n: 42 });
	});

	test("json returns undefined when text isn't JSON", () => {
		const r = new ToolResult({
			content: [{ type: "text", text: "not json" }],
		});
		expect(r.json).toBeUndefined();
	});

	test("json returns undefined when there's no text", () => {
		const r = new ToolResult({});
		expect(r.json).toBeUndefined();
	});

	test("data prefers structuredContent over parsed text", () => {
		const r = new ToolResult({
			content: [{ type: "text", text: '{"from":"text"}' }],
			structuredContent: { from: "structured" },
		});
		expect(r.data).toEqual({ from: "structured" });
	});

	test("data falls back to parsed text when no structuredContent", () => {
		const r = new ToolResult({
			content: [{ type: "text", text: '{"n":1}' }],
		});
		expect(r.data).toEqual({ n: 1 });
	});

	test("data returns undefined when neither source is present", () => {
		expect(new ToolResult({}).data).toBeUndefined();
	});
});

describe("Nanoapp — Anthropic host (no window.openai)", () => {
	test("auto-connects via Anthropic App when no window.openai", async () => {
		const app = new Nanoapp({ name: "T", version: "1" });
		await app.ready;
		expect(fakeApps).toHaveLength(1);
	});

	test("applies theme, style vars, and fonts on ready", async () => {
		nextHostContext = {
			theme: "dark",
			styles: { variables: { "--x": "1" }, css: { fonts: "@font-face{}" } },
		};
		const app = new Nanoapp({ name: "T", version: "1" });
		await app.ready;
		expect(appliedTheme).toBe("dark");
		expect(appliedVars).toEqual({ "--x": "1" });
		expect(appliedFonts).toBe("@font-face{}");
	});

	test("autoApplyTheme:false skips theme application", async () => {
		nextHostContext = { theme: "dark" };
		const app = new Nanoapp({
			name: "T",
			version: "1",
			autoApplyTheme: false,
		});
		await app.ready;
		expect(appliedTheme).toBeUndefined();
	});

	test("callTool routes to App.callServerTool and wraps result", async () => {
		const app = new Nanoapp({ name: "T", version: "1" });
		const result = await app.callTool("hello", { x: 1 });
		expect(result).toBeInstanceOf(ToolResult);
		expect(result.json).toEqual({ called: true });
	});

	test("onToolResult forwards externally-triggered results", async () => {
		const app = new Nanoapp({ name: "T", version: "1" });
		await app.ready;
		const received: unknown[] = [];
		app.onToolResult((r) => received.push(r));
		fakeApps[0].ontoolresult?.({ content: [{ type: "text", text: "ext" }] });
		expect(received).toHaveLength(1);
		expect((received[0] as InstanceType<typeof ToolResult>).text).toBe("ext");
	});

	test("onContextChange fires on host context updates", async () => {
		const app = new Nanoapp({ name: "T", version: "1" });
		await app.ready;
		const received: unknown[] = [];
		app.onContextChange((c) => received.push(c));
		nextHostContext = { theme: "light", locale: "fr-FR" };
		fakeApps[0].onhostcontextchanged?.();
		expect(received).toHaveLength(1);
		expect((received[0] as { theme: string }).theme).toBe("light");
		expect((received[0] as { locale: string }).locale).toBe("fr-FR");
	});

	test("unsubscribe stops further callbacks", async () => {
		const app = new Nanoapp({ name: "T", version: "1" });
		await app.ready;
		let calls = 0;
		const unsub = app.onContextChange(() => calls++);
		nextHostContext = { theme: "light" };
		fakeApps[0].onhostcontextchanged?.();
		unsub();
		fakeApps[0].onhostcontextchanged?.();
		expect(calls).toBe(1);
	});

	test("sendFollowUp dispatches via App.sendMessage", async () => {
		const app = new Nanoapp({ name: "T", version: "1" });
		const calls: unknown[] = [];
		await app.ready;
		fakeApps[0].sendMessage = async (params) => {
			calls.push(params);
			return {};
		};
		const ok = await app.sendFollowUp("hi");
		expect(ok).toBe(true);
		expect(calls[0]).toEqual({
			role: "user",
			content: [{ type: "text", text: "hi" }],
		});
	});

	test("setState keeps state in memory", async () => {
		const app = new Nanoapp({ name: "T", version: "1" });
		await app.setState({ a: 1 });
		expect(app.state).toEqual({ a: 1 });
	});
});

describe("Nanoapp — ChatGPT host (window.openai present)", () => {
	function setupOpenAi(overrides: Record<string, unknown> = {}) {
		const handlers: Record<string, EventListener[]> = {};
		const win = {
			openai: {
				theme: "light" as const,
				displayMode: "inline" as const,
				locale: "en-US",
				widgetState: { initial: true },
				setWidgetState: mock(async (_s: unknown) => {}),
				callTool: mock(async (_name: string, _args: unknown) => ({
					content: [{ type: "text", text: '{"from":"openai"}' }],
					structuredContent: { ok: true },
				})),
				sendFollowUpMessage: mock(async (_p: unknown) => {}),
				requestDisplayMode: mock(async (p: { mode: string }) => ({
					mode: p.mode,
				})),
				...overrides,
			},
			addEventListener: (type: string, l: EventListener) => {
				handlers[type] ??= [];
				handlers[type].push(l);
			},
			removeEventListener: () => {},
		};
		(globalThis as { window?: unknown }).window = win;
		return {
			win,
			emit(type: string, detail?: unknown) {
				for (const l of handlers[type] ?? []) {
					l({ detail } as unknown as Event);
				}
			},
		};
	}

	test("uses window.openai and skips Anthropic App construction", async () => {
		setupOpenAi();
		const app = new Nanoapp({ name: "T", version: "1" });
		await app.ready;
		expect(fakeApps).toHaveLength(0);
	});

	test("populates context from window.openai", async () => {
		setupOpenAi();
		const app = new Nanoapp({ name: "T", version: "1" });
		await app.ready;
		expect(app.context.theme).toBe("light");
		expect(app.context.displayMode).toBe("inline");
		expect(app.context.locale).toBe("en-US");
	});

	test("applies theme on init", async () => {
		setupOpenAi();
		const app = new Nanoapp({ name: "T", version: "1" });
		await app.ready;
		expect(appliedTheme).toBe("light");
	});

	test("callTool routes to window.openai.callTool", async () => {
		const { win } = setupOpenAi();
		const app = new Nanoapp({ name: "T", version: "1" });
		const result = await app.callTool("hello", { x: 1 });
		expect(win.openai.callTool).toHaveBeenCalledWith("hello", { x: 1 });
		expect(result.structured).toEqual({ ok: true });
	});

	test("setState forwards to setWidgetState", async () => {
		const { win } = setupOpenAi();
		const app = new Nanoapp({ name: "T", version: "1" });
		await app.setState({ a: 1 });
		expect(win.openai.setWidgetState).toHaveBeenCalledWith({ a: 1 });
		expect(app.state).toEqual({ a: 1 });
	});

	test("sendFollowUp forwards to sendFollowUpMessage", async () => {
		const { win } = setupOpenAi();
		const app = new Nanoapp({ name: "T", version: "1" });
		const ok = await app.sendFollowUp("next");
		expect(ok).toBe(true);
		expect(win.openai.sendFollowUpMessage).toHaveBeenCalledWith({
			prompt: "next",
		});
	});

	test("requestDisplayMode translates pip to PiP", async () => {
		const { win } = setupOpenAi();
		const app = new Nanoapp({ name: "T", version: "1" });
		await app.requestDisplayMode("pip");
		expect(win.openai.requestDisplayMode).toHaveBeenCalledWith({ mode: "PiP" });
	});

	test("openai:set_globals event updates context and fires listeners", async () => {
		const { win, emit } = setupOpenAi();
		const app = new Nanoapp({ name: "T", version: "1" });
		await app.ready;
		const seen: unknown[] = [];
		app.onContextChange((c) => seen.push(c));
		win.openai.theme = "dark";
		win.openai.locale = "ja-JP";
		emit("openai:set_globals");
		expect(seen).toHaveLength(1);
		expect((seen[0] as { theme: string }).theme).toBe("dark");
		expect(appliedTheme).toBe("dark");
	});

	test("openai:set_globals skips context fanout when nothing changed", async () => {
		const { emit } = setupOpenAi();
		const app = new Nanoapp({ name: "T", version: "1" });
		await app.ready;
		let calls = 0;
		app.onContextChange(() => calls++);
		emit("openai:set_globals");
		emit("openai:set_globals");
		expect(calls).toBe(0);
	});

	test("openai:set_globals fires tool result listeners when toolOutput appears", async () => {
		const { win, emit } = setupOpenAi();
		const app = new Nanoapp({ name: "T", version: "1" });
		await app.ready;
		const seen: unknown[] = [];
		app.onToolResult((r) => seen.push(r));
		(win.openai as Record<string, unknown>).toolOutput = {
			content: [{ type: "text", text: "from host" }],
		};
		emit("openai:set_globals");
		expect(seen).toHaveLength(1);
		expect((seen[0] as InstanceType<typeof ToolResult>).text).toBe("from host");
	});
});
