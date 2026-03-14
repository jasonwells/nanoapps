import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { RegisterFn } from "./define-app.ts";

/** Core session data stored per MCP session. */
export interface SessionData {
	transport: WebStandardStreamableHTTPServerTransport;
	server: McpServer;
}

/**
 * Pluggable session store. Implementations manage session lifecycle including
 * idle timeouts and cleanup. `delete` must call `transport.close()` on the
 * removed session to release resources.
 */
export interface SessionStore {
	/** Retrieve a session. Implementations should reset any idle timeout. */
	get(
		sessionId: string,
	): SessionData | undefined | Promise<SessionData | undefined>;
	/** Store a new session. */
	set(sessionId: string, session: SessionData): void | Promise<void>;
	/** Remove a session and close its transport. */
	delete(sessionId: string): void | Promise<void>;
}

/** In-memory session store with TTL-based eviction. */
export class MemorySessionStore implements SessionStore {
	private sessions = new Map<
		string,
		{ data: SessionData; timer: ReturnType<typeof setTimeout> }
	>();
	private ttl: number;

	constructor(ttlMs = 30 * 60 * 1000) {
		this.ttl = ttlMs;
	}

	get(sessionId: string): SessionData | undefined {
		const entry = this.sessions.get(sessionId);
		if (entry) {
			clearTimeout(entry.timer);
			entry.timer = setTimeout(() => this.delete(sessionId), this.ttl);
		}
		return entry?.data;
	}

	set(sessionId: string, session: SessionData): void {
		const existing = this.sessions.get(sessionId);
		if (existing) clearTimeout(existing.timer);

		this.sessions.set(sessionId, {
			data: session,
			timer: setTimeout(() => this.delete(sessionId), this.ttl),
		});
	}

	delete(sessionId: string): void {
		const entry = this.sessions.get(sessionId);
		if (entry) {
			clearTimeout(entry.timer);
			this.sessions.delete(sessionId);
			entry.data.transport.close();
		}
	}
}

export interface McpHandlerOptions {
	name: string;
	version: string;
	registrations: RegisterFn[];
	/** Session idle timeout in ms (used by default MemorySessionStore). Default: 30 minutes. */
	sessionTtlMs?: number;
	/** Custom session store. When provided, `sessionTtlMs` is ignored. */
	sessionStore?: SessionStore;
	/**
	 * Extract auth info from an incoming request. Called once per request.
	 * Only read headers — do not consume the request body.
	 */
	resolveAuth?: (
		request: Request,
	) => AuthInfo | undefined | Promise<AuthInfo | undefined>;
}

export function createMcpHandler(options: McpHandlerOptions) {
	const store: SessionStore =
		options.sessionStore ?? new MemorySessionStore(options.sessionTtlMs);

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
		const existing = sessionId ? await store.get(sessionId) : undefined;
		if (existing) {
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
				if (transport.sessionId) store.delete(transport.sessionId);
			};
		}

		await server.connect(transport);
		const response = await transport.handleRequest(request, {
			parsedBody: body,
			authInfo,
		});

		const newSessionId = transport.sessionId;
		if (stateful && newSessionId) {
			await store.set(newSessionId, { transport, server });
		} else {
			// Stateless — clean up transport immediately
			transport.close();
		}

		return response;
	};
}
