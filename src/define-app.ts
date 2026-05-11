import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
	RESOURCE_MIME_TYPE,
	registerAppResource,
	registerAppTool,
} from "@modelcontextprotocol/ext-apps/server";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { z } from "zod";

type ToolContent = { type: string; text?: string; [key: string]: unknown };

export interface ToolContext {
	authInfo?: AuthInfo;
	sessionId?: string;
}

/**
 * Full tool result shape. Handlers can also return a string (wrapped as text
 * content) or a `ToolContent[]` (set as `content`).
 *
 * - `content` — narration visible to the model
 * - `structuredContent` — JSON visible to BOTH model and widget (OpenAI Apps SDK)
 * - `_meta` — widget-only payload, never sent to the model (OpenAI Apps SDK)
 */
export interface ToolResultObject {
	content?: ToolContent[];
	structuredContent?: Record<string, unknown>;
	_meta?: Record<string, unknown>;
	isError?: boolean;
}

type ToolResult = string | ToolContent[] | ToolResultObject;

type ToolHandler = (
	args: Record<string, unknown>,
	context: ToolContext,
) => Promise<ToolResult>;

/** A Zod raw shape — an object whose values are Zod types (e.g. `{ name: z.string() }`). */
type ZodRawShape = Record<string, z.ZodType>;

/**
 * Content Security Policy for a widget. Uses the camelCase keys from the
 * unified MCP Apps spec; nanoapps also emits the snake_case `openai/widgetCSP`
 * alias for ChatGPT compatibility.
 */
export interface WidgetCSP {
	connectDomains?: string[];
	resourceDomains?: string[];
	frameDomains?: string[];
}

/** Per-tool fields that map to OpenAI Apps SDK conventions. */
interface OpenAiToolFields {
	/** Status text shown while the tool is running (≤64 chars). */
	invoking?: string;
	/** Status text shown after the tool completes (≤64 chars). */
	invoked?: string;
	/** Whether the widget may call this tool back via `window.openai.callTool`. */
	widgetAccessible?: boolean;
}

/** App-level fields that describe the UI resource itself. */
interface WidgetMetadata {
	/** Override the resource MIME type. Default `text/html;profile=mcp-app`; set to `text/html+skybridge` for ChatGPT. */
	mimeType?: string;
	/** Human-readable summary of the widget for the model. */
	widgetDescription?: string;
	/** Prefer a visible border + background around the widget. */
	widgetPrefersBorder?: boolean;
	/** Dedicated origin for the widget sandbox (host-specific format). */
	widgetDomain?: string;
	/** CSP for the widget's outgoing connections / resources / frames. */
	widgetCSP?: WidgetCSP;
}

export interface ToolDefinition extends OpenAiToolFields {
	/** Tool name — prefixed with app name to form the full MCP tool name (e.g. "add_task" → "kanban_add_task"). */
	name: string;
	description: string;
	/** Zod raw shape for tool input (e.g. `{ name: z.string() }`). Defaults to {} (no params). */
	inputSchema?: ZodRawShape;
	/** Return a string (shorthand for text content), a content array, or a full result object. */
	handler: ToolHandler;
}

interface SingleToolDefinition extends OpenAiToolFields, WidgetMetadata {
	/** Unique tool name, also used as the directory name under src/apps/ */
	name: string;
	title: string;
	description: string;
	/** Zod raw shape for tool input (e.g. `{ name: z.string() }`). Defaults to {} (no params). */
	inputSchema?: ZodRawShape;
	/** Return a string (shorthand for text content), a content array, or a full result object. */
	handler: ToolHandler;
}

interface MultiToolDefinition extends WidgetMetadata {
	/** App name, used as the directory name and resource URI prefix (e.g. "kanban" → ui://kanban/app.html). */
	name: string;
	title: string;
	/** Multiple tools that share the same UI resource. Each tool name is prefixed with the app name. */
	tools: ToolDefinition[];
}

type AppDefinition = SingleToolDefinition | MultiToolDefinition;

export type RegisterFn = (server: McpServer) => void;

interface NanoApp {
	name: string;
	register: RegisterFn;
}

function isMultiTool(def: AppDefinition): def is MultiToolDefinition {
	return "tools" in def;
}

function normalizeResult(result: ToolResult) {
	if (typeof result === "string") {
		return { content: [{ type: "text" as const, text: result }] };
	}
	if (Array.isArray(result)) {
		return { content: result };
	}
	return result;
}

function wrapHandler(toolName: string, handler: ToolHandler) {
	return async (
		args: Record<string, unknown>,
		extra: { authInfo?: AuthInfo; sessionId?: string } = {},
	) => {
		try {
			const context: ToolContext = {
				authInfo: extra.authInfo,
				sessionId: extra.sessionId,
			};
			return normalizeResult(await handler(args, context));
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			console.error(`  tool "${toolName}" error:`, err);
			return {
				content: [{ type: "text" as const, text: message }],
				isError: true,
			};
		}
	};
}

const OPENAI = {
	outputTemplate: "openai/outputTemplate",
	invoking: "openai/toolInvocation/invoking",
	invoked: "openai/toolInvocation/invoked",
	widgetAccessible: "openai/widgetAccessible",
	widgetDescription: "openai/widgetDescription",
	widgetPrefersBorder: "openai/widgetPrefersBorder",
	widgetDomain: "openai/widgetDomain",
	widgetCSP: "openai/widgetCSP",
} as const;

/**
 * Build the `_meta` object for a tool. Always emits `ui.resourceUri` (unified
 * MCP Apps) and `openai/outputTemplate` (OpenAI Apps SDK alias). Optional
 * OpenAI fields are emitted only when provided.
 */
function buildToolMeta(resourceUri: string, tool: OpenAiToolFields) {
	const meta: Record<string, unknown> = {
		ui: { resourceUri },
		[OPENAI.outputTemplate]: resourceUri,
	};
	if (tool.invoking !== undefined) meta[OPENAI.invoking] = tool.invoking;
	if (tool.invoked !== undefined) meta[OPENAI.invoked] = tool.invoked;
	if (tool.widgetAccessible !== undefined) {
		meta[OPENAI.widgetAccessible] = tool.widgetAccessible;
	}
	return meta;
}

/**
 * Build the `_meta` object for a UI resource. Emits both the unified
 * `ui.*` shape and OpenAI's `openai/widget*` aliases (and the legacy
 * snake_case CSP) so the same resource works in both hosts.
 */
function buildResourceMeta(widget: WidgetMetadata) {
	const ui: Record<string, unknown> = {};
	const meta: Record<string, unknown> = {};

	if (widget.widgetDescription !== undefined) {
		meta[OPENAI.widgetDescription] = widget.widgetDescription;
	}
	if (widget.widgetPrefersBorder !== undefined) {
		ui.prefersBorder = widget.widgetPrefersBorder;
		meta[OPENAI.widgetPrefersBorder] = widget.widgetPrefersBorder;
	}
	if (widget.widgetDomain !== undefined) {
		ui.domain = widget.widgetDomain;
		meta[OPENAI.widgetDomain] = widget.widgetDomain;
	}
	if (widget.widgetCSP !== undefined) {
		ui.csp = widget.widgetCSP;
		meta[OPENAI.widgetCSP] = {
			connect_domains: widget.widgetCSP.connectDomains ?? [],
			resource_domains: widget.widgetCSP.resourceDomains ?? [],
			frame_domains: widget.widgetCSP.frameDomains ?? [],
		};
	}

	if (Object.keys(ui).length > 0) meta.ui = ui;
	return meta;
}

function registerResource(
	server: McpServer,
	resourceUri: string,
	htmlDir: string | undefined,
	widget: WidgetMetadata,
) {
	const htmlPath = htmlDir
		? join(htmlDir, "app.html")
		: join(import.meta.dir, "app.html");
	const mimeType = widget.mimeType ?? RESOURCE_MIME_TYPE;
	const resourceMeta = buildResourceMeta(widget);
	const resourceOptions: Record<string, unknown> = { mimeType };
	if (Object.keys(resourceMeta).length > 0)
		resourceOptions._meta = resourceMeta;

	let cachedHtml: string | undefined;
	registerAppResource(
		server,
		resourceUri,
		resourceUri,
		resourceOptions,
		async () => {
			try {
				cachedHtml ??= await readFile(htmlPath, "utf-8");
				return {
					contents: [
						{
							uri: resourceUri,
							mimeType,
							text: cachedHtml,
						},
					],
				};
			} catch (err) {
				const message = err instanceof Error ? err.message : String(err);
				console.error(`  resource "${resourceUri}" error:`, err);
				return {
					contents: [
						{
							uri: resourceUri,
							mimeType: "text/plain",
							text: `Error loading UI: ${message}`,
						},
					],
				};
			}
		},
	);
}

export function defineApp(definition: AppDefinition): NanoApp {
	const { name, title } = definition;
	const resourceUri = `ui://${name}/app.html`;

	return {
		name,
		register(server: McpServer, htmlDir?: string | false) {
			const hasUi = htmlDir !== false;

			if (isMultiTool(definition)) {
				for (const tool of definition.tools) {
					const fullName = `${name}_${tool.name}`;
					const handler = wrapHandler(fullName, tool.handler);
					if (hasUi) {
						registerAppTool(
							server,
							fullName,
							{
								title: `${title}: ${tool.description}`,
								description: tool.description,
								inputSchema: tool.inputSchema ?? {},
								_meta: buildToolMeta(resourceUri, tool),
							},
							handler,
						);
					} else {
						server.tool(
							fullName,
							`${title}: ${tool.description}`,
							tool.inputSchema ?? {},
							handler,
						);
					}
				}
			} else {
				const handler = wrapHandler(name, definition.handler);
				if (hasUi) {
					registerAppTool(
						server,
						name,
						{
							title,
							description: definition.description,
							inputSchema: definition.inputSchema ?? {},
							_meta: buildToolMeta(resourceUri, definition),
						},
						handler,
					);
				} else {
					server.tool(
						name,
						definition.description,
						definition.inputSchema ?? {},
						handler,
					);
				}
			}

			if (hasUi) {
				registerResource(server, resourceUri, htmlDir, definition);
			}
		},
	};
}
