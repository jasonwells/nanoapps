import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
	RESOURCE_MIME_TYPE,
	registerAppResource,
	registerAppTool,
} from "@modelcontextprotocol/ext-apps/server";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { z } from "zod";

type ToolContent = { type: string; text?: string; [key: string]: unknown };

/** A Zod raw shape — an object whose values are Zod types (e.g. `{ name: z.string() }`). */
type ZodRawShape = Record<string, z.ZodType>;

interface AppDefinition {
	/** Unique tool name, also used as the directory name under src/apps/ */
	name: string;
	title: string;
	description: string;
	/** Zod raw shape for tool input (e.g. `{ name: z.string() }`). Defaults to {} (no params). */
	inputSchema?: ZodRawShape;
	/** Return a string (shorthand for text content) or a full content array. */
	handler: (args: Record<string, unknown>) => Promise<string | ToolContent[]>;
}

export type RegisterFn = (server: McpServer) => void;

interface NanoApp {
	name: string;
	register: RegisterFn;
}

export function defineApp(definition: AppDefinition): NanoApp {
	const { name, title, description, inputSchema = {}, handler } = definition;
	const resourceUri = `ui://${name}/app.html`;

	return {
		name,
		register(server: McpServer, htmlDir?: string) {
			registerAppTool(
				server,
				name,
				{
					title,
					description,
					inputSchema,
					_meta: { ui: { resourceUri } },
				},
				async (args: Record<string, unknown>) => {
					try {
						const result = await handler(args);
						const content =
							typeof result === "string"
								? [{ type: "text" as const, text: result }]
								: result;
						return { content };
					} catch (err) {
						const message = err instanceof Error ? err.message : String(err);
						console.error(`  tool "${name}" error:`, err);
						return {
							content: [{ type: "text" as const, text: message }],
							isError: true,
						};
					}
				},
			);

			const htmlPath = htmlDir
				? join(htmlDir, "app.html")
				: join(import.meta.dir, "..", "dist", name, "app.html");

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
		},
	};
}
