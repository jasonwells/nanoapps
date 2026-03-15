import type { Context } from "hono";
import type { McpHandlerOptions } from "./mcp.ts";
import { createMcpHandler } from "./mcp.ts";

export function mcpHandler(options: McpHandlerOptions) {
	const handler = createMcpHandler(options);
	return (c: Context) => handler(c.req.raw);
}
