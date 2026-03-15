import { describe, expect, test } from "bun:test";
import type { RegisterFn } from "./define-app.ts";
import { defineApp } from "./define-app.ts";
import { createMcpHandler } from "./mcp.ts";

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
