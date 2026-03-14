import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { Context } from "hono";
import type { RegisterFn } from "./define-app.ts";

interface McpHandlerOptions {
	name: string;
	version: string;
	registrations: RegisterFn[];
	/** Session idle timeout in ms. Default: 30 minutes. */
	sessionTtlMs?: number;
}

interface Session {
	transport: WebStandardStreamableHTTPServerTransport;
	server: McpServer;
	timer: ReturnType<typeof setTimeout>;
}

export function createMcpHandler(options: McpHandlerOptions) {
	const ttl = options.sessionTtlMs ?? 30 * 60 * 1000;
	const sessions = new Map<string, Session>();

	function buildServer(): McpServer {
		const server = new McpServer({
			name: options.name,
			version: options.version,
		});
		for (const register of options.registrations) {
			try {
				register(server);
			} catch (err) {
				console.error("  failed to register app:", err);
			}
		}
		return server;
	}

	function evict(sessionId: string) {
		const session = sessions.get(sessionId);
		if (session) {
			clearTimeout(session.timer);
			sessions.delete(sessionId);
			session.transport.close();
		}
	}

	function touch(sessionId: string) {
		const session = sessions.get(sessionId);
		if (session) {
			clearTimeout(session.timer);
			session.timer = setTimeout(() => evict(sessionId), ttl);
		}
	}

	return async (c: Context) => {
		const sessionId = c.req.header("mcp-session-id");

		// Existing session
		const existing = sessionId ? sessions.get(sessionId) : undefined;
		if (existing) {
			touch(sessionId as string);
			return existing.transport.handleRequest(c.req.raw);
		}

		// GET/DELETE with an unknown session → 404
		if (c.req.method !== "POST") {
			return c.json(
				{
					jsonrpc: "2.0",
					error: { code: -32000, message: "Session not found" },
					id: null,
				},
				404,
			);
		}

		// Parse body to determine stateful vs stateless
		const body = await c.req.json();
		const isInitialize = body?.method === "initialize";
		const stateful = isInitialize || !!sessionId;

		const transport = new WebStandardStreamableHTTPServerTransport({
			sessionIdGenerator: stateful ? () => crypto.randomUUID() : undefined,
			enableJsonResponse: true,
		});

		const server = buildServer();

		if (stateful) {
			transport.onclose = () => {
				if (transport.sessionId) evict(transport.sessionId);
			};
		}

		await server.connect(transport);
		const response = await transport.handleRequest(c.req.raw, {
			parsedBody: body,
		});

		const newSessionId = transport.sessionId;
		if (stateful && newSessionId) {
			sessions.set(newSessionId, {
				transport,
				server,
				timer: setTimeout(() => evict(newSessionId), ttl),
			});
		}

		return response;
	};
}
