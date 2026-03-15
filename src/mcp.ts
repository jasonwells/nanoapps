import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { RegisterFn } from "./define-app.ts";

export interface McpHandlerOptions {
	name: string;
	version: string;
	registrations: RegisterFn[];
	/** Session idle timeout in ms. Default: 30 minutes. */
	sessionTtlMs?: number;
	/**
	 * Extract auth info from an incoming request. Called once per request.
	 * Only read headers — do not consume the request body.
	 */
	resolveAuth?: (
		request: Request,
	) => AuthInfo | undefined | Promise<AuthInfo | undefined>;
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

	function describeRequest(body: {
		method?: string;
		params?: Record<string, unknown>;
	}): string {
		const method: string = body?.method ?? "unknown";
		const params = body?.params;
		if (method === "tools/call" && params?.name) {
			return `${method} ${params.name}`;
		}
		if (method === "resources/read" && params?.uri) {
			return `${method} ${params.uri}`;
		}
		return method;
	}

	return async (request: Request) => {
		const sessionId = request.headers.get("mcp-session-id");
		const authInfo = options.resolveAuth
			? await options.resolveAuth(request)
			: undefined;

		// Existing session
		const existing = sessionId ? sessions.get(sessionId) : undefined;
		if (existing) {
			touch(sessionId as string);
			const body = request.method === "POST" ? await request.json() : undefined;
			if (body?.method) {
				const short = sessionId?.slice(0, 8);
				console.log(`  mcp ← ${describeRequest(body)} [session:${short}]`);
			}
			return existing.transport.handleRequest(request, {
				parsedBody: body,
				authInfo,
			});
		}

		// Unknown session ID → 404 (GET/DELETE or POST with stale session)
		if (request.method !== "POST" || sessionId) {
			console.log(
				`  mcp ← ${request.method} [session not found: ${sessionId?.slice(0, 8)}]`,
			);
			return Response.json(
				{
					jsonrpc: "2.0",
					error: { code: -32000, message: "Session not found" },
					id: null,
				},
				{ status: 404 },
			);
		}

		// Parse body to determine stateful vs stateless
		const body = await request.json();
		const isInitialize = body?.method === "initialize";
		const stateful = isInitialize;
		console.log(
			`  mcp ← ${describeRequest(body)} [${stateful ? "stateful" : "stateless"}]`,
		);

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
		const response = await transport.handleRequest(request, {
			parsedBody: body,
			authInfo,
		});

		const newSessionId = transport.sessionId;
		if (stateful && newSessionId) {
			sessions.set(newSessionId, {
				transport,
				server,
				timer: setTimeout(() => evict(newSessionId), ttl),
			});
		} else {
			// Stateless — clean up transport immediately
			transport.close();
		}

		return response;
	};
}
