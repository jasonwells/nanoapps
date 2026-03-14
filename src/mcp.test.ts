import { describe, expect, test } from "bun:test";
import type { RegisterFn, ToolContext } from "./define-app.ts";
import { defineApp } from "./define-app.ts";
import {
	createMcpHandler,
	type SessionData,
	type SessionStore,
} from "./mcp.ts";

const echoApp = defineApp({
	name: "echo",
	title: "Echo",
	description: "Echoes input",
	handler: async () => "echo-ok",
});

function createHandler(opts?: { sessionTtlMs?: number }) {
	return createMcpHandler({
		name: "test",
		version: "0.0.1",
		registrations: [echoApp.register],
		...opts,
	});
}

const MCP_HEADERS = {
	"Content-Type": "application/json",
	Accept: "application/json, text/event-stream",
};

function mcpRequest(
	handler: (request: Request) => Promise<Response>,
	body: object,
) {
	return handler(
		new Request("http://localhost/mcp", {
			method: "POST",
			headers: MCP_HEADERS,
			body: JSON.stringify(body),
		}),
	);
}

describe("createMcpHandler — stateless", () => {
	const handler = createHandler();

	test("tools/list returns registered tools", async () => {
		const res = await mcpRequest(handler, {
			jsonrpc: "2.0",
			id: 1,
			method: "tools/list",
		});
		expect(res.status).toBe(200);
		const data = (await res.json()) as {
			result: { tools: { name: string }[] };
		};
		const names = data.result.tools.map((t) => t.name);
		expect(names).toContain("echo");
	});

	test("resources/list returns registered resources", async () => {
		const res = await mcpRequest(handler, {
			jsonrpc: "2.0",
			id: 1,
			method: "resources/list",
		});
		expect(res.status).toBe(200);
		const data = (await res.json()) as {
			result: { resources: { uri: string }[] };
		};
		const uris = data.result.resources.map((r) => r.uri);
		expect(uris).toContain("ui://echo/app.html");
	});

	test("tools/call invokes handler and returns result", async () => {
		const res = await mcpRequest(handler, {
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: { name: "echo", arguments: {} },
		});
		expect(res.status).toBe(200);
		const data = (await res.json()) as {
			result: { content: { type: string; text: string }[] };
		};
		expect(data.result.content[0].text).toBe("echo-ok");
	});
});

describe("createMcpHandler — stale sessions", () => {
	const handler = createHandler();

	test("GET with unknown session ID returns 404", async () => {
		const res = await handler(
			new Request("http://localhost/mcp", {
				method: "GET",
				headers: {
					...MCP_HEADERS,
					"mcp-session-id": "nonexistent-session-id",
				},
			}),
		);
		expect(res.status).toBe(404);
		const data = (await res.json()) as { error: { code: number } };
		expect(data.error.code).toBe(-32000);
	});

	test("DELETE with unknown session ID returns 404", async () => {
		const res = await handler(
			new Request("http://localhost/mcp", {
				method: "DELETE",
				headers: {
					...MCP_HEADERS,
					"mcp-session-id": "nonexistent-session-id",
				},
			}),
		);
		expect(res.status).toBe(404);
		const data = (await res.json()) as { error: { code: number } };
		expect(data.error.code).toBe(-32000);
	});

	test("disconnect does not cause stack overflow", async () => {
		// Initialize a session
		const initRes = await mcpRequest(handler, {
			jsonrpc: "2.0",
			id: 1,
			method: "initialize",
			params: {
				protocolVersion: "2025-03-26",
				capabilities: {},
				clientInfo: { name: "test", version: "1.0.0" },
			},
		});
		const sessionId = initRes.headers.get("mcp-session-id") ?? "";
		expect(sessionId).not.toBe("");

		// DELETE the session (inspector disconnect) — should not throw
		const res = await handler(
			new Request("http://localhost/mcp", {
				method: "DELETE",
				headers: {
					...MCP_HEADERS,
					"mcp-session-id": sessionId,
				},
			}),
		);
		expect(res.status).toBe(200);

		// Session should be gone — subsequent request gets 404
		const afterRes = await handler(
			new Request("http://localhost/mcp", {
				method: "GET",
				headers: {
					...MCP_HEADERS,
					"mcp-session-id": sessionId,
				},
			}),
		);
		expect(afterRes.status).toBe(404);
	});
});

describe("createMcpHandler — stateful", () => {
	const handler = createHandler();

	test("initialize returns session ID header", async () => {
		const res = await mcpRequest(handler, {
			jsonrpc: "2.0",
			id: 1,
			method: "initialize",
			params: {
				protocolVersion: "2025-03-26",
				capabilities: {},
				clientInfo: { name: "test", version: "1.0.0" },
			},
		});
		expect(res.status).toBe(200);
		expect(res.headers.get("mcp-session-id")).toBeTruthy();
	});

	test("session ID can be reused for subsequent requests", async () => {
		const initRes = await mcpRequest(handler, {
			jsonrpc: "2.0",
			id: 1,
			method: "initialize",
			params: {
				protocolVersion: "2025-03-26",
				capabilities: {},
				clientInfo: { name: "test", version: "1.0.0" },
			},
		});
		const sessionId = initRes.headers.get("mcp-session-id") ?? "";
		expect(sessionId).not.toBe("");

		const res = await handler(
			new Request("http://localhost/mcp", {
				method: "POST",
				headers: { ...MCP_HEADERS, "mcp-session-id": sessionId },
				body: JSON.stringify({
					jsonrpc: "2.0",
					id: 2,
					method: "tools/list",
				}),
			}),
		);
		expect(res.status).toBe(200);
		const data = (await res.json()) as {
			result: { tools: { name: string }[] };
		};
		expect(data.result.tools.map((t) => t.name)).toContain("echo");
	});
});

describe("createMcpHandler — error handling", () => {
	const throwingRegister: RegisterFn = () => {
		throw new Error("register boom");
	};

	const throwingApp = defineApp({
		name: "throws",
		title: "Throws",
		description: "Always throws",
		handler: async () => {
			throw new Error("handler boom");
		},
	});

	test("throwing register does not prevent other apps from loading", async () => {
		const handler = createMcpHandler({
			name: "test",
			version: "0.0.1",
			registrations: [throwingRegister, echoApp.register],
		});

		const res = await mcpRequest(handler, {
			jsonrpc: "2.0",
			id: 1,
			method: "tools/list",
		});
		expect(res.status).toBe(200);
		const data = (await res.json()) as {
			result: { tools: { name: string }[] };
		};
		expect(data.result.tools.map((t) => t.name)).toContain("echo");
	});

	test("throwing tool handler returns MCP error response", async () => {
		const handler = createMcpHandler({
			name: "test",
			version: "0.0.1",
			registrations: [throwingApp.register],
		});

		const res = await mcpRequest(handler, {
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: { name: "throws", arguments: {} },
		});
		expect(res.status).toBe(200);
		const data = (await res.json()) as {
			result: {
				content: { type: string; text: string }[];
				isError: boolean;
			};
		};
		expect(data.result.isError).toBe(true);
		expect(data.result.content[0].text).toBe("handler boom");
	});
});

describe("createMcpHandler — session TTL", () => {
	test("session expires after TTL elapses", async () => {
		const handler = createMcpHandler({
			name: "test",
			version: "0.0.1",
			registrations: [echoApp.register],
			sessionTtlMs: 10,
		});

		const initRes = await mcpRequest(handler, {
			jsonrpc: "2.0",
			id: 1,
			method: "initialize",
			params: {
				protocolVersion: "2025-03-26",
				capabilities: {},
				clientInfo: { name: "test", version: "1.0.0" },
			},
		});
		const sessionId = initRes.headers.get("mcp-session-id") ?? "";
		expect(sessionId).not.toBe("");

		await Bun.sleep(50);

		const res = await handler(
			new Request("http://localhost/mcp", {
				method: "GET",
				headers: {
					...MCP_HEADERS,
					"mcp-session-id": sessionId,
				},
			}),
		);
		expect(res.status).toBe(404);
	});
});

describe("createMcpHandler — resolveAuth", () => {
	test("auth info flows through to tool handler (stateless)", async () => {
		let capturedContext: ToolContext | undefined;
		const authApp = defineApp({
			name: "auth-test",
			title: "Auth Test",
			description: "Captures auth context",
			handler: async (_args, context) => {
				capturedContext = context;
				return "ok";
			},
		});

		const handler = createMcpHandler({
			name: "test",
			version: "0.0.1",
			registrations: [authApp.register],
			resolveAuth: async (req) => {
				const token = req.headers.get("authorization") ?? "";
				return {
					token,
					clientId: "user-42",
					scopes: ["read", "write"],
				};
			},
		});

		await mcpRequest(handler, {
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: { name: "auth-test", arguments: {} },
		});

		expect(capturedContext?.authInfo).toBeDefined();
		expect(capturedContext?.authInfo?.clientId).toBe("user-42");
		expect(capturedContext?.authInfo?.scopes).toEqual(["read", "write"]);
	});

	test("no resolveAuth results in undefined authInfo", async () => {
		let capturedContext: ToolContext | undefined;
		const authApp = defineApp({
			name: "no-auth",
			title: "No Auth",
			description: "No auth",
			handler: async (_args, context) => {
				capturedContext = context;
				return "ok";
			},
		});

		const handler = createMcpHandler({
			name: "test",
			version: "0.0.1",
			registrations: [authApp.register],
		});

		await mcpRequest(handler, {
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: { name: "no-auth", arguments: {} },
		});

		expect(capturedContext?.authInfo).toBeUndefined();
	});

	test("auth info flows through on stateful session requests", async () => {
		let capturedContext: ToolContext | undefined;
		const authApp = defineApp({
			name: "auth-stateful",
			title: "Auth Stateful",
			description: "Auth in session",
			handler: async (_args, context) => {
				capturedContext = context;
				return "ok";
			},
		});

		let callCount = 0;
		const handler = createMcpHandler({
			name: "test",
			version: "0.0.1",
			registrations: [authApp.register],
			resolveAuth: async () => {
				callCount++;
				return { token: "t", clientId: `call-${callCount}`, scopes: [] };
			},
		});

		// Initialize session
		const initRes = await mcpRequest(handler, {
			jsonrpc: "2.0",
			id: 1,
			method: "initialize",
			params: {
				protocolVersion: "2025-03-26",
				capabilities: {},
				clientInfo: { name: "test", version: "1.0.0" },
			},
		});
		const sessionId = initRes.headers.get("mcp-session-id") ?? "";

		// Call tool on existing session
		await handler(
			new Request("http://localhost/mcp", {
				method: "POST",
				headers: { ...MCP_HEADERS, "mcp-session-id": sessionId },
				body: JSON.stringify({
					jsonrpc: "2.0",
					id: 2,
					method: "tools/call",
					params: { name: "auth-stateful", arguments: {} },
				}),
			}),
		);

		expect(capturedContext?.authInfo?.clientId).toBe("call-2");
		expect(callCount).toBe(2);
	});

	test("resolveAuth extra data is available in handler", async () => {
		let capturedContext: ToolContext | undefined;
		const authApp = defineApp({
			name: "auth-extra",
			title: "Auth Extra",
			description: "Auth with extra data",
			handler: async (_args, context) => {
				capturedContext = context;
				return "ok";
			},
		});

		const handler = createMcpHandler({
			name: "test",
			version: "0.0.1",
			registrations: [authApp.register],
			resolveAuth: async () => ({
				token: "jwt-xyz",
				clientId: "user-1",
				scopes: [],
				extra: { email: "user@example.com", role: "admin" },
			}),
		});

		await mcpRequest(handler, {
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: { name: "auth-extra", arguments: {} },
		});

		expect(capturedContext?.authInfo?.extra).toEqual({
			email: "user@example.com",
			role: "admin",
		});
	});
});

describe("createMcpHandler — custom sessionStore", () => {
	function createTestStore(tracer?: (event: string) => void): SessionStore {
		const stored = new Map<string, SessionData>();
		return {
			get(id) {
				tracer?.(`get:${id.slice(0, 8)}`);
				return stored.get(id);
			},
			set(id, session) {
				tracer?.(`set:${id.slice(0, 8)}`);
				stored.set(id, session);
			},
			delete(id) {
				tracer?.(`delete:${id.slice(0, 8)}`);
				const entry = stored.get(id);
				if (entry) {
					stored.delete(id);
					entry.transport.close();
				}
			},
		};
	}

	test("uses custom store for session lifecycle", async () => {
		const calls: string[] = [];

		const handler = createMcpHandler({
			name: "test",
			version: "0.0.1",
			registrations: [echoApp.register],
			sessionStore: createTestStore((e) => calls.push(e)),
		});

		// Initialize session — should call set
		const initRes = await mcpRequest(handler, {
			jsonrpc: "2.0",
			id: 1,
			method: "initialize",
			params: {
				protocolVersion: "2025-03-26",
				capabilities: {},
				clientInfo: { name: "test", version: "1.0.0" },
			},
		});
		const sessionId = initRes.headers.get("mcp-session-id") ?? "";
		expect(sessionId).not.toBe("");
		expect(calls).toContain(`set:${sessionId.slice(0, 8)}`);

		// Subsequent request — should call get
		calls.length = 0;
		const res = await handler(
			new Request("http://localhost/mcp", {
				method: "POST",
				headers: { ...MCP_HEADERS, "mcp-session-id": sessionId },
				body: JSON.stringify({
					jsonrpc: "2.0",
					id: 2,
					method: "tools/list",
				}),
			}),
		);
		expect(res.status).toBe(200);
		expect(calls).toContain(`get:${sessionId.slice(0, 8)}`);
	});

	test("sessionTtlMs is ignored when custom store is provided", async () => {
		const handler = createMcpHandler({
			name: "test",
			version: "0.0.1",
			registrations: [echoApp.register],
			sessionStore: createTestStore(),
			sessionTtlMs: 10, // Should be ignored
		});

		const initRes = await mcpRequest(handler, {
			jsonrpc: "2.0",
			id: 1,
			method: "initialize",
			params: {
				protocolVersion: "2025-03-26",
				capabilities: {},
				clientInfo: { name: "test", version: "1.0.0" },
			},
		});
		const sessionId = initRes.headers.get("mcp-session-id") ?? "";

		// Wait longer than sessionTtlMs — session should still exist
		// because the custom store has no TTL
		await Bun.sleep(50);

		const res = await handler(
			new Request("http://localhost/mcp", {
				method: "POST",
				headers: { ...MCP_HEADERS, "mcp-session-id": sessionId },
				body: JSON.stringify({
					jsonrpc: "2.0",
					id: 2,
					method: "tools/list",
				}),
			}),
		);
		expect(res.status).toBe(200);
	});
});
