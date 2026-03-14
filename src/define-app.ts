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

type ToolHandler = (
	args: Record<string, unknown>,
	context: ToolContext,
) => Promise<string | ToolContent[]>;

/** A Zod raw shape — an object whose values are Zod types (e.g. `{ name: z.string() }`). */
type ZodRawShape = Record<string, z.ZodType>;

export interface ToolDefinition {
	/** Tool name — prefixed with app name to form the full MCP tool name (e.g. "add_task" → "kanban_add_task"). */
	name: string;
	description: string;
	/** Zod raw shape for tool input (e.g. `{ name: z.string() }`). Defaults to {} (no params). */
	inputSchema?: ZodRawShape;
	/** Return a string (shorthand for text content) or a full content array. */
	handler: ToolHandler;
}

interface SingleToolDefinition {
	/** Unique tool name, also used as the directory name under src/apps/ */
	name: string;
	title: string;
	description: string;
	/** Zod raw shape for tool input (e.g. `{ name: z.string() }`). Defaults to {} (no params). */
	inputSchema?: ZodRawShape;
	/** Return a string (shorthand for text content) or a full content array. */
	handler: ToolHandler;
}

interface MultiToolDefinition {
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
			const result = await handler(args, context);
			const content =
				typeof result === "string"
					? [{ type: "text" as const, text: result }]
					: result;
			return { content };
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

function registerResource(
	server: McpServer,
	resourceUri: string,
	htmlDir: string | undefined,
) {
	const htmlPath = htmlDir
		? join(htmlDir, "app.html")
		: join(import.meta.dir, "app.html");

	let cachedHtml: string | undefined;
	registerAppResource(
		server,
		resourceUri,
		resourceUri,
		{ mimeType: RESOURCE_MIME_TYPE },
		async () => {
			try {
				cachedHtml ??= await readFile(htmlPath, "utf-8");
				return {
					contents: [
						{
							uri: resourceUri,
							mimeType: RESOURCE_MIME_TYPE,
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
								_meta: { ui: { resourceUri } },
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
							_meta: { ui: { resourceUri } },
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
				registerResource(server, resourceUri, htmlDir);
			}
		},
	};
}
