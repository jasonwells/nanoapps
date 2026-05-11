/**
 * Client-side helper for nanoapp UIs.
 *
 * `Nanoapp` auto-detects the host (ChatGPT's `window.openai` or Anthropic MCP
 * Apps via `@modelcontextprotocol/ext-apps`), auto-connects, auto-applies the
 * host theme, and exposes a single API for the operations both hosts support.
 *
 * @example
 * import { Nanoapp } from "nanoapps/ui";
 *
 * const app = new Nanoapp({ name: "Hello", version: "0.1.0" });
 * await app.ready;
 *
 * const result = await app.callTool("hello", {});
 * console.log(result.text, result.json, result.structured);
 *
 * app.onToolResult((r) => render(r));
 * app.onContextChange((ctx) => console.log(ctx.theme));
 */

import {
	App,
	applyDocumentTheme,
	applyHostFonts,
	applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";

type ContentBlock = {
	type: string;
	text?: string;
	[key: string]: unknown;
};

interface RawToolResult {
	content?: ContentBlock[];
	structuredContent?: Record<string, unknown>;
	_meta?: Record<string, unknown>;
	isError?: boolean;
}

export type Theme = "light" | "dark";
export type DisplayMode = "inline" | "fullscreen" | "pip";

export interface NanoappContext {
	theme?: Theme;
	displayMode?: DisplayMode;
	locale?: string;
	userAgent?: string;
	/** Maximum allowed widget height in pixels (OpenAI only). */
	maxHeight?: number;
	/** Mobile safe-area insets in pixels. */
	safeArea?: { top: number; right: number; bottom: number; left: number };
}

export interface NanoappOptions {
	name: string;
	version: string;
	/** Apply host theme/styles automatically. Default: true. */
	autoApplyTheme?: boolean;
}

const UNCACHED = Symbol("uncached");

/**
 * Unified tool-call result. Hosts have different conventions; this class
 * normalises them so widgets don't have to branch.
 */
export class ToolResult {
	/** Full response content array (model-visible narration). */
	readonly content: ContentBlock[];
	/** Structured data (OpenAI `structuredContent`) — visible to model AND widget. */
	readonly structured?: Record<string, unknown>;
	/** Widget-only metadata (OpenAI `_meta` on response) — hidden from model. */
	readonly meta?: Record<string, unknown>;
	/** True if the tool reported an error. */
	readonly isError: boolean;

	#text: string | undefined | typeof UNCACHED = UNCACHED;
	#json: unknown = UNCACHED;

	constructor(raw: RawToolResult) {
		this.content = raw.content ?? [];
		this.structured = raw.structuredContent;
		this.meta = raw._meta;
		this.isError = raw.isError ?? false;
	}

	/** First text content block as a string, or undefined. */
	get text(): string | undefined {
		if (this.#text === UNCACHED) {
			this.#text = this.content.find((c) => c.type === "text")?.text;
		}
		return this.#text;
	}

	/**
	 * `text` parsed as JSON, cached. Returns `undefined` if there's no text
	 * or it isn't valid JSON. Prefer `data` when you just want the payload
	 * regardless of which host shape it came in.
	 */
	get json(): unknown {
		if (this.#json === UNCACHED) {
			this.#json = undefined;
			const t = this.text;
			if (t) {
				try {
					this.#json = JSON.parse(t);
				} catch {}
			}
		}
		return this.#json;
	}

	/**
	 * Payload regardless of host: `structured` (OpenAI `structuredContent`)
	 * when present, otherwise `json` (Anthropic's JSON-encoded text content).
	 */
	get data(): unknown {
		return this.structured ?? this.json;
	}
}

type ToolResultListener = (result: ToolResult) => void;
type ContextListener = (ctx: NanoappContext) => void;

/** Subset of `window.openai` we use. Hosts may expose more. */
interface OpenAiGlobals {
	toolInput?: Record<string, unknown>;
	toolOutput?: RawToolResult | null;
	toolResponseMetadata?: Record<string, unknown> | null;
	widgetState?: unknown;
	theme?: Theme;
	displayMode?: "inline" | "fullscreen" | "PiP";
	maxHeight?: number;
	safeArea?: { top: number; right: number; bottom: number; left: number };
	locale?: string;
	userAgent?: string;
	setWidgetState?: (state: unknown) => Promise<void>;
	callTool?: (name: string, args: Record<string, unknown>) => Promise<unknown>;
	sendFollowUpMessage?: (params: {
		prompt: string;
		scrollToBottom?: boolean;
	}) => Promise<void>;
	requestDisplayMode?: (params: {
		mode: "inline" | "fullscreen" | "PiP";
	}) => Promise<{ mode: string }>;
}

declare global {
	interface Window {
		openai?: OpenAiGlobals;
	}
}

const OPENAI_GLOBALS_EVENT = "openai:set_globals";

function normaliseDisplayMode(
	mode: string | undefined,
): DisplayMode | undefined {
	if (!mode) return undefined;
	const lower = mode.toLowerCase();
	if (lower === "inline" || lower === "fullscreen" || lower === "pip") {
		return lower;
	}
	return undefined;
}

function toOpenAiDisplayMode(
	mode: DisplayMode,
): "inline" | "fullscreen" | "PiP" {
	return mode === "pip" ? "PiP" : mode;
}

/**
 * Detects ChatGPT's `window.openai` global. We re-check on each access during
 * startup because some host implementations inject the global after first
 * paint.
 */
function detectOpenAi(): OpenAiGlobals | undefined {
	if (typeof window === "undefined") return undefined;
	return window.openai;
}

export class Nanoapp {
	#options: NanoappOptions;
	#contextListeners = new Set<ContextListener>();
	#toolResultListeners = new Set<ToolResultListener>();
	#openai?: OpenAiGlobals;
	#app?: App;
	#context: NanoappContext = {};
	#state: unknown;
	#ready: Promise<void>;
	#lastToolOutput?: RawToolResult | null;

	constructor(options: NanoappOptions) {
		this.#options = options;
		this.#ready = this.#init();
	}

	/** Resolves once the host is connected and initial context applied. */
	get ready(): Promise<void> {
		return this.#ready;
	}

	/** Snapshot of the current host context (theme, displayMode, etc.). */
	get context(): NanoappContext {
		return this.#context;
	}

	/** Current widget state. Returns `undefined` if never set or on Anthropic hosts. */
	get state(): unknown {
		return this.#state;
	}

	/** Subscribe to host context changes. Returns an unsubscribe function. */
	onContextChange(listener: ContextListener): () => void {
		this.#contextListeners.add(listener);
		return () => this.#contextListeners.delete(listener);
	}

	/**
	 * Subscribe to externally-triggered tool results (results from tool calls
	 * the model made directly, not the widget). Returns an unsubscribe function.
	 */
	onToolResult(listener: ToolResultListener): () => void {
		this.#toolResultListeners.add(listener);
		return () => this.#toolResultListeners.delete(listener);
	}

	/** Call a server tool. Works in both hosts. */
	async callTool(
		name: string,
		args: Record<string, unknown> = {},
	): Promise<ToolResult> {
		await this.#ready;
		if (this.#openai?.callTool) {
			const raw = (await this.#openai.callTool(name, args)) as RawToolResult;
			return new ToolResult(raw ?? {});
		}
		if (this.#app) {
			const raw = await this.#app.callServerTool({ name, arguments: args });
			return new ToolResult(raw as RawToolResult);
		}
		throw new Error("Nanoapp: no host transport available");
	}

	/**
	 * Persist widget state across re-renders. ChatGPT-native; on Anthropic
	 * hosts the value is kept in memory only.
	 */
	async setState(state: unknown): Promise<void> {
		this.#state = state;
		if (this.#openai?.setWidgetState) {
			await this.#openai.setWidgetState(state);
		}
	}

	/**
	 * Post a follow-up turn to the conversation as if the user typed it.
	 * Works in both hosts. Returns `false` if the host doesn't support it.
	 */
	async sendFollowUp(prompt: string): Promise<boolean> {
		await this.#ready;
		if (this.#openai?.sendFollowUpMessage) {
			await this.#openai.sendFollowUpMessage({ prompt });
			return true;
		}
		if (this.#app) {
			await this.#app.sendMessage({
				role: "user",
				content: [{ type: "text", text: prompt }],
			});
			return true;
		}
		return false;
	}

	/**
	 * Request a different widget display mode (`inline`, `fullscreen`, `pip`).
	 * Returns the mode the host actually granted, or `undefined` if
	 * unsupported.
	 */
	async requestDisplayMode(
		mode: DisplayMode,
	): Promise<DisplayMode | undefined> {
		await this.#ready;
		if (this.#openai?.requestDisplayMode) {
			const res = await this.#openai.requestDisplayMode({
				mode: toOpenAiDisplayMode(mode),
			});
			return normaliseDisplayMode(res?.mode);
		}
		if (this.#app) {
			const res = await this.#app.requestDisplayMode({ mode });
			return res?.mode as DisplayMode | undefined;
		}
		return undefined;
	}

	async #init(): Promise<void> {
		this.#openai = detectOpenAi();
		if (this.#openai) {
			this.#initOpenAi(this.#openai);
		} else {
			await this.#initAnthropic();
		}
	}

	#initOpenAi(openai: OpenAiGlobals): void {
		this.#updateContextFromOpenAi(openai);
		this.#state = openai.widgetState;
		this.#lastToolOutput = openai.toolOutput ?? null;
		if (this.#options.autoApplyTheme !== false && this.#context.theme) {
			applyDocumentTheme(this.#context.theme);
		}
		if (typeof window !== "undefined") {
			window.addEventListener(OPENAI_GLOBALS_EVENT, () => {
				const o = window.openai;
				if (!o) return;
				this.#openai = o;
				const next = this.#buildContextFromOpenAi(o);
				const prev = this.#context;
				if (contextChanged(prev, next)) {
					this.#context = next;
					if (
						this.#options.autoApplyTheme !== false &&
						next.theme &&
						next.theme !== prev.theme
					) {
						applyDocumentTheme(next.theme);
					}
					for (const listener of this.#contextListeners) listener(next);
				}
				if (o.toolOutput && o.toolOutput !== this.#lastToolOutput) {
					this.#lastToolOutput = o.toolOutput;
					const result = new ToolResult(o.toolOutput);
					for (const listener of this.#toolResultListeners) listener(result);
				}
				if (o.widgetState !== this.#state) this.#state = o.widgetState;
			});
		}
	}

	#buildContextFromOpenAi(o: OpenAiGlobals): NanoappContext {
		return {
			theme: o.theme,
			displayMode: normaliseDisplayMode(o.displayMode),
			locale: o.locale,
			userAgent: o.userAgent,
			maxHeight: o.maxHeight,
			safeArea: o.safeArea,
		};
	}

	#updateContextFromOpenAi(o: OpenAiGlobals): void {
		this.#context = this.#buildContextFromOpenAi(o);
	}

	async #initAnthropic(): Promise<void> {
		const app = new App({
			name: this.#options.name,
			version: this.#options.version,
		});
		this.#app = app;

		app.onhostcontextchanged = () => this.#applyAnthropicContext();
		app.ontoolresult = (raw: RawToolResult) => {
			const result = new ToolResult(raw);
			for (const listener of this.#toolResultListeners) listener(result);
		};

		await app.connect();
		this.#applyAnthropicContext();
	}

	#applyAnthropicContext(): void {
		const app = this.#app;
		if (!app) return;
		const ctx = app.getHostContext();
		if (!ctx) return;

		if (this.#options.autoApplyTheme !== false) {
			if (ctx.theme) applyDocumentTheme(ctx.theme);
			if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
			if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
		}

		this.#context = {
			theme: ctx.theme,
			displayMode: ctx.displayMode as DisplayMode | undefined,
			locale: ctx.locale,
			userAgent: ctx.userAgent,
		};
		for (const listener of this.#contextListeners) listener(this.#context);
	}
}

function contextChanged(a: NanoappContext, b: NanoappContext): boolean {
	return (
		a.theme !== b.theme ||
		a.displayMode !== b.displayMode ||
		a.locale !== b.locale ||
		a.userAgent !== b.userAgent ||
		a.maxHeight !== b.maxHeight ||
		a.safeArea !== b.safeArea
	);
}
