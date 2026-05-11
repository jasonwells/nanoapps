import { beforeEach, describe, expect, mock, test } from "bun:test";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

type ToolHandler = (
	args: Record<string, unknown>,
	extra?: { authInfo?: unknown; sessionId?: string },
) => Promise<{ content: unknown[]; isError?: boolean }>;

type ResourceHandler = () => Promise<{
	contents: { uri: string; mimeType: string; text: string }[];
}>;

interface CapturedTool {
	name: string;
	options: Record<string, unknown>;
	handler: ToolHandler;
}

const capturedTools: CapturedTool[] = [];
let capturedResourceUri: string | undefined;
let capturedResourceOptions: Record<string, unknown> | undefined;
let capturedResourceHandler: ResourceHandler | undefined;

mock.module("@modelcontextprotocol/ext-apps/server", () => ({
	registerAppTool: (
		_server: unknown,
		name: string,
		options: Record<string, unknown>,
		handler: ToolHandler,
	) => {
		capturedTools.push({ name, options, handler });
	},
	registerAppResource: (
		_server: unknown,
		uri: string,
		_name: string,
		options: Record<string, unknown>,
		handler: ResourceHandler,
	) => {
		capturedResourceUri = uri;
		capturedResourceOptions = options;
		capturedResourceHandler = handler;
	},
	RESOURCE_MIME_TYPE: "text/html;profile=mcp-app",
}));

const { defineApp } = await import("./define-app.ts");

/** Fake McpServer that captures server.tool() calls in the same capturedTools array. */
function fakeServer() {
	return {
		tool: (
			name: string,
			description: string,
			inputSchema: Record<string, unknown>,
			handler: ToolHandler,
		) => {
			capturedTools.push({
				name,
				options: { description, inputSchema },
				handler,
			});
		},
	} as never;
}

beforeEach(() => {
	capturedTools.length = 0;
	capturedResourceUri = undefined;
	capturedResourceOptions = undefined;
	capturedResourceHandler = undefined;
});

const base = {
	name: "test-tool",
	title: "Test Tool",
	description: "A test tool",
	handler: async () => "hello",
};

describe("defineApp — single tool", () => {
	test("returns NanoApp with correct name", () => {
		expect(defineApp(base).name).toBe("test-tool");
	});

	test("returns NanoApp with register function", () => {
		expect(typeof defineApp(base).register).toBe("function");
	});

	test("registers tool with correct name and metadata", () => {
		defineApp(base).register({} as never);
		expect(capturedTools[0].name).toBe("test-tool");
		expect(capturedTools[0].options.title).toBe("Test Tool");
		expect(capturedTools[0].options.description).toBe("A test tool");
	});

	test("constructs resource URI from app name", () => {
		defineApp({ ...base, name: "my-app" }).register({} as never);
		expect(capturedResourceUri).toBe("ui://my-app/app.html");
	});

	test("sets resource URI in tool _meta", () => {
		defineApp(base).register({} as never);
		const meta = capturedTools[0].options._meta as {
			ui: { resourceUri: string };
		};
		expect(meta.ui.resourceUri).toBe("ui://test-tool/app.html");
	});

	test("defaults inputSchema to empty object", () => {
		defineApp(base).register({} as never);
		expect(capturedTools[0].options.inputSchema).toEqual({});
	});

	test("passes custom inputSchema through", () => {
		const schema = { foo: "bar" };
		defineApp({ ...base, inputSchema: schema }).register({} as never);
		expect(capturedTools[0].options.inputSchema).toEqual(schema);
	});

	test("wraps string handler result in text content", async () => {
		defineApp({ ...base, handler: async () => "hello world" }).register(
			{} as never,
		);
		const result = await capturedTools[0].handler({});
		expect(result).toEqual({
			content: [{ type: "text", text: "hello world" }],
		});
	});

	test("passes array handler result through", async () => {
		const content = [{ type: "text", text: "custom" }];
		defineApp({ ...base, handler: async () => content }).register({} as never);
		const result = await capturedTools[0].handler({});
		expect(result).toEqual({ content });
	});

	test("forwards arguments to handler", async () => {
		let received: Record<string, unknown> | undefined;
		defineApp({
			...base,
			handler: async (args) => {
				received = args;
				return "ok";
			},
		}).register({} as never);
		await capturedTools[0].handler({ foo: "bar" });
		expect(received).toEqual({ foo: "bar" });
	});

	test("returns isError when handler throws an Error", async () => {
		defineApp({
			...base,
			handler: async () => {
				throw new Error("boom");
			},
		}).register({} as never);
		const result = await capturedTools[0].handler({});
		expect(result).toEqual({
			content: [{ type: "text", text: "boom" }],
			isError: true,
		});
	});

	test("returns isError when handler throws a non-Error", async () => {
		defineApp({
			...base,
			handler: async () => {
				throw "string error";
			},
		}).register({} as never);
		const result = await capturedTools[0].handler({});
		expect(result).toEqual({
			content: [{ type: "text", text: "string error" }],
			isError: true,
		});
	});

	test("resource handler returns error when HTML file is missing", async () => {
		defineApp(base).register({} as never);
		const result = await capturedResourceHandler?.();
		expect(result?.contents[0].mimeType).toBe("text/plain");
		expect(result?.contents[0].text).toMatch(/Error loading UI:/);
	});

	test("uses custom htmlDir when passed as second arg", async () => {
		const dir = join(tmpdir(), `nanoapps-test-${crypto.randomUUID()}`);
		await mkdir(dir, { recursive: true });
		await writeFile(join(dir, "app.html"), "<html>custom</html>");

		const app = defineApp(base);
		app.register({} as never, dir);

		const result = await capturedResourceHandler?.();
		expect(result?.contents[0].text).toBe("<html>custom</html>");

		await rm(dir, { recursive: true });
	});

	test("co-located fallback resolves app.html next to tool", async () => {
		defineApp(base).register({} as never);
		const result = await capturedResourceHandler?.();
		expect(result?.contents[0].mimeType).toBe("text/plain");
		expect(result?.contents[0].text).toMatch(/Error loading UI:/);
	});

	test("registers exactly one tool", () => {
		defineApp(base).register({} as never);
		expect(capturedTools).toHaveLength(1);
	});

	test("forwards auth context to handler", async () => {
		let received: unknown;
		defineApp({
			...base,
			handler: async (_args, context) => {
				received = context;
				return "ok";
			},
		}).register({} as never);
		const authInfo = {
			token: "tok",
			clientId: "client-1",
			scopes: ["read"],
		};
		await capturedTools[0].handler({}, { authInfo, sessionId: "sess-1" });
		expect(received).toEqual({ authInfo, sessionId: "sess-1" });
	});

	test("context defaults when extra is omitted", async () => {
		let received: unknown;
		defineApp({
			...base,
			handler: async (_args, context) => {
				received = context;
				return "ok";
			},
		}).register({} as never);
		await capturedTools[0].handler({});
		expect(received).toEqual({ authInfo: undefined, sessionId: undefined });
	});
});

describe("defineApp — multi-tool", () => {
	const multiDef = {
		name: "kanban",
		title: "Kanban Board",
		tools: [
			{
				name: "add_task",
				description: "Add a task",
				handler: async () => "added",
			},
			{
				name: "move_task",
				description: "Move a task",
				handler: async () => "moved",
			},
			{
				name: "delete_task",
				description: "Delete a task",
				handler: async () => "deleted",
			},
		],
	};

	test("returns NanoApp with app name", () => {
		expect(defineApp(multiDef).name).toBe("kanban");
	});

	test("registers all tools", () => {
		defineApp(multiDef).register({} as never);
		expect(capturedTools).toHaveLength(3);
	});

	test("prefixes tool names with app name", () => {
		defineApp(multiDef).register({} as never);
		expect(capturedTools.map((t) => t.name)).toEqual([
			"kanban_add_task",
			"kanban_move_task",
			"kanban_delete_task",
		]);
	});

	test("all tools share the same resource URI", () => {
		defineApp(multiDef).register({} as never);
		for (const tool of capturedTools) {
			const meta = tool.options._meta as { ui: { resourceUri: string } };
			expect(meta.ui.resourceUri).toBe("ui://kanban/app.html");
		}
	});

	test("registers resource once", () => {
		defineApp(multiDef).register({} as never);
		expect(capturedResourceUri).toBe("ui://kanban/app.html");
	});

	test("sets title from app title and tool description", () => {
		defineApp(multiDef).register({} as never);
		expect(capturedTools[0].options.title).toBe("Kanban Board: Add a task");
		expect(capturedTools[1].options.title).toBe("Kanban Board: Move a task");
		expect(capturedTools[2].options.title).toBe("Kanban Board: Delete a task");
	});

	test("each tool handler works independently", async () => {
		defineApp(multiDef).register({} as never);
		const results = await Promise.all(capturedTools.map((t) => t.handler({})));
		expect(results.map((r) => r.content)).toEqual([
			[{ type: "text", text: "added" }],
			[{ type: "text", text: "moved" }],
			[{ type: "text", text: "deleted" }],
		]);
	});

	test("tool error handling works for multi-tool", async () => {
		defineApp({
			name: "multi",
			title: "Multi",
			tools: [
				{
					name: "fail",
					description: "Fails",
					handler: async () => {
						throw new Error("multi-boom");
					},
				},
			],
		}).register({} as never);
		const result = await capturedTools[0].handler({});
		expect(result).toEqual({
			content: [{ type: "text", text: "multi-boom" }],
			isError: true,
		});
	});

	test("defaults inputSchema to empty object per tool", () => {
		defineApp(multiDef).register({} as never);
		for (const tool of capturedTools) {
			expect(tool.options.inputSchema).toEqual({});
		}
	});

	test("passes custom inputSchema per tool", () => {
		const schema = { foo: "bar" };
		defineApp({
			name: "app",
			title: "App",
			tools: [
				{
					name: "t",
					description: "d",
					inputSchema: schema,
					handler: async () => "ok",
				},
			],
		}).register({} as never);
		expect(capturedTools[0].options.inputSchema).toEqual(schema);
	});

	test("forwards auth context to multi-tool handler", async () => {
		let received: unknown;
		defineApp({
			name: "ctx",
			title: "Ctx",
			tools: [
				{
					name: "op",
					description: "Op",
					handler: async (_args, context) => {
						received = context;
						return "ok";
					},
				},
			],
		}).register({} as never);
		const authInfo = { token: "t", clientId: "c", scopes: [] as string[] };
		await capturedTools[0].handler({}, { authInfo, sessionId: "s-2" });
		expect(received).toEqual({ authInfo, sessionId: "s-2" });
	});
});

describe("defineApp — tool-only (no UI)", () => {
	test("single tool: no resource registered when htmlDir is false", () => {
		defineApp(base).register(fakeServer(), false);
		expect(capturedTools).toHaveLength(1);
		expect(capturedResourceUri).toBeUndefined();
		expect(capturedResourceHandler).toBeUndefined();
	});

	test("single tool: no _meta.ui on tool when htmlDir is false", () => {
		defineApp(base).register(fakeServer(), false);
		expect(capturedTools[0].options._meta).toBeUndefined();
	});

	test("single tool: handler still works without UI", async () => {
		defineApp({ ...base, handler: async () => "no-ui" }).register(
			fakeServer(),
			false,
		);
		const result = await capturedTools[0].handler({});
		expect(result).toEqual({
			content: [{ type: "text", text: "no-ui" }],
		});
	});

	test("multi-tool: no resource registered when htmlDir is false", () => {
		defineApp({
			name: "multi",
			title: "Multi",
			tools: [
				{ name: "a", description: "A", handler: async () => "a" },
				{ name: "b", description: "B", handler: async () => "b" },
			],
		}).register(fakeServer(), false);
		expect(capturedTools).toHaveLength(2);
		expect(capturedResourceUri).toBeUndefined();
		expect(capturedResourceHandler).toBeUndefined();
	});

	test("multi-tool: no _meta.ui on any tool when htmlDir is false", () => {
		defineApp({
			name: "multi",
			title: "Multi",
			tools: [
				{ name: "a", description: "A", handler: async () => "a" },
				{ name: "b", description: "B", handler: async () => "b" },
			],
		}).register(fakeServer(), false);
		for (const tool of capturedTools) {
			expect(tool.options._meta).toBeUndefined();
		}
	});

	test("multi-tool: handlers still work without UI", async () => {
		defineApp({
			name: "multi",
			title: "Multi",
			tools: [
				{ name: "a", description: "A", handler: async () => "result-a" },
				{ name: "b", description: "B", handler: async () => "result-b" },
			],
		}).register(fakeServer(), false);
		const results = await Promise.all(capturedTools.map((t) => t.handler({})));
		expect(results.map((r) => r.content)).toEqual([
			[{ type: "text", text: "result-a" }],
			[{ type: "text", text: "result-b" }],
		]);
	});

	test("tool-only handler receives auth context", async () => {
		let received: unknown;
		defineApp({
			...base,
			handler: async (_args, context) => {
				received = context;
				return "ok";
			},
		}).register(fakeServer(), false);
		const authInfo = { token: "x", clientId: "y", scopes: [] as string[] };
		await capturedTools[0].handler({}, { authInfo });
		expect(received).toEqual({ authInfo, sessionId: undefined });
	});
});

describe("defineApp — OpenAI Apps SDK compatibility", () => {
	test("always emits openai/outputTemplate alongside ui.resourceUri", () => {
		defineApp(base).register({} as never);
		const meta = capturedTools[0].options._meta as Record<string, unknown>;
		expect(meta["openai/outputTemplate"]).toBe("ui://test-tool/app.html");
		expect((meta.ui as { resourceUri: string }).resourceUri).toBe(
			"ui://test-tool/app.html",
		);
	});

	test("omits optional openai tool fields by default", () => {
		defineApp(base).register({} as never);
		const meta = capturedTools[0].options._meta as Record<string, unknown>;
		expect(meta["openai/toolInvocation/invoking"]).toBeUndefined();
		expect(meta["openai/toolInvocation/invoked"]).toBeUndefined();
		expect(meta["openai/widgetAccessible"]).toBeUndefined();
	});

	test("emits invoking, invoked, widgetAccessible when configured", () => {
		defineApp({
			...base,
			invoking: "Saying hello…",
			invoked: "Said hello",
			widgetAccessible: true,
		}).register({} as never);
		const meta = capturedTools[0].options._meta as Record<string, unknown>;
		expect(meta["openai/toolInvocation/invoking"]).toBe("Saying hello…");
		expect(meta["openai/toolInvocation/invoked"]).toBe("Said hello");
		expect(meta["openai/widgetAccessible"]).toBe(true);
	});

	test("multi-tool: openai fields are per-tool", () => {
		defineApp({
			name: "k",
			title: "K",
			tools: [
				{
					name: "a",
					description: "A",
					invoking: "doing a",
					handler: async () => "a",
				},
				{
					name: "b",
					description: "B",
					widgetAccessible: true,
					handler: async () => "b",
				},
			],
		}).register({} as never);
		const metaA = capturedTools[0].options._meta as Record<string, unknown>;
		const metaB = capturedTools[1].options._meta as Record<string, unknown>;
		expect(metaA["openai/toolInvocation/invoking"]).toBe("doing a");
		expect(metaA["openai/widgetAccessible"]).toBeUndefined();
		expect(metaB["openai/toolInvocation/invoking"]).toBeUndefined();
		expect(metaB["openai/widgetAccessible"]).toBe(true);
	});

	test("defaults resource mimeType to MCP Apps unified spec", () => {
		defineApp(base).register({} as never);
		expect(capturedResourceOptions?.mimeType).toBe("text/html;profile=mcp-app");
	});

	test("opts into skybridge MIME via app config", () => {
		defineApp({ ...base, mimeType: "text/html+skybridge" }).register(
			{} as never,
		);
		expect(capturedResourceOptions?.mimeType).toBe("text/html+skybridge");
	});

	test("resource contents inherit configured MIME type", async () => {
		const dir = join(tmpdir(), `nanoapps-test-${crypto.randomUUID()}`);
		await mkdir(dir, { recursive: true });
		await writeFile(join(dir, "app.html"), "<html>x</html>");
		defineApp({ ...base, mimeType: "text/html+skybridge" }).register(
			{} as never,
			dir,
		);
		const result = await capturedResourceHandler?.();
		expect(result?.contents[0].mimeType).toBe("text/html+skybridge");
		await rm(dir, { recursive: true });
	});

	test("omits resource _meta when no widget metadata configured", () => {
		defineApp(base).register({} as never);
		expect(capturedResourceOptions?._meta).toBeUndefined();
	});

	test("emits widget metadata aliases on resource _meta", () => {
		defineApp({
			...base,
			widgetDescription: "Says hello",
			widgetPrefersBorder: true,
			widgetDomain: "hello.example.com",
			widgetCSP: {
				connectDomains: ["https://api.example.com"],
				resourceDomains: ["https://cdn.example.com"],
			},
		}).register({} as never);
		const meta = capturedResourceOptions?._meta as Record<string, unknown>;
		expect(meta["openai/widgetDescription"]).toBe("Says hello");
		expect(meta["openai/widgetPrefersBorder"]).toBe(true);
		expect(meta["openai/widgetDomain"]).toBe("hello.example.com");
		expect(meta["openai/widgetCSP"]).toEqual({
			connect_domains: ["https://api.example.com"],
			resource_domains: ["https://cdn.example.com"],
			frame_domains: [],
		});
		const ui = meta.ui as Record<string, unknown>;
		expect(ui.prefersBorder).toBe(true);
		expect(ui.domain).toBe("hello.example.com");
		expect(ui.csp).toEqual({
			connectDomains: ["https://api.example.com"],
			resourceDomains: ["https://cdn.example.com"],
		});
	});

	test("widget metadata can be set on multi-tool app", () => {
		defineApp({
			name: "k",
			title: "K",
			widgetDescription: "Multi widget",
			widgetPrefersBorder: false,
			tools: [{ name: "x", description: "X", handler: async () => "x" }],
		}).register({} as never);
		const meta = capturedResourceOptions?._meta as Record<string, unknown>;
		expect(meta["openai/widgetDescription"]).toBe("Multi widget");
		expect(meta["openai/widgetPrefersBorder"]).toBe(false);
	});

	test("handler can return structuredContent + content + _meta object", async () => {
		defineApp({
			...base,
			handler: async () => ({
				content: [{ type: "text" as const, text: "narration" }],
				structuredContent: { count: 3 },
				_meta: { "openai/widgetSessionId": "abc" },
			}),
		}).register({} as never);
		const result = await capturedTools[0].handler({});
		expect(result).toEqual({
			content: [{ type: "text", text: "narration" }],
			structuredContent: { count: 3 },
			_meta: { "openai/widgetSessionId": "abc" },
		});
	});

	test("handler can return only structuredContent", async () => {
		defineApp({
			...base,
			handler: async () => ({ structuredContent: { ok: true } }),
		}).register({} as never);
		const result = await capturedTools[0].handler({});
		expect(result).toEqual({ structuredContent: { ok: true } });
	});

	test("isError flag survives object return shape", async () => {
		defineApp({
			...base,
			handler: async () => ({
				content: [{ type: "text" as const, text: "bad" }],
				isError: true,
			}),
		}).register({} as never);
		const result = await capturedTools[0].handler({});
		expect(result).toEqual({
			content: [{ type: "text", text: "bad" }],
			isError: true,
		});
	});
});
