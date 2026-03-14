import { beforeEach, describe, expect, mock, test } from "bun:test";

type ToolHandler = (
	args: Record<string, unknown>,
) => Promise<{ content: unknown[] }>;

let capturedToolName: string | undefined;
let capturedToolOptions: Record<string, unknown> | undefined;
let capturedToolHandler: ToolHandler | undefined;
let capturedResourceUri: string | undefined;

mock.module("@modelcontextprotocol/ext-apps/server", () => ({
	registerAppTool: (
		_server: unknown,
		name: string,
		options: Record<string, unknown>,
		handler: ToolHandler,
	) => {
		capturedToolName = name;
		capturedToolOptions = options;
		capturedToolHandler = handler;
	},
	registerAppResource: (_server: unknown, uri: string) => {
		capturedResourceUri = uri;
	},
	RESOURCE_MIME_TYPE: "text/html;profile=mcp-app",
}));

const { defineApp } = await import("./define-app.ts");

beforeEach(() => {
	capturedToolName = undefined;
	capturedToolOptions = undefined;
	capturedToolHandler = undefined;
	capturedResourceUri = undefined;
});

const base = {
	name: "test-tool",
	title: "Test Tool",
	description: "A test tool",
	handler: async () => "hello",
};

describe("defineApp", () => {
	test("returns NanoApp with correct name", () => {
		expect(defineApp(base).name).toBe("test-tool");
	});

	test("returns NanoApp with register function", () => {
		expect(typeof defineApp(base).register).toBe("function");
	});

	test("registers tool with correct name and metadata", () => {
		defineApp(base).register({} as never);
		expect(capturedToolName).toBe("test-tool");
		expect(capturedToolOptions?.title).toBe("Test Tool");
		expect(capturedToolOptions?.description).toBe("A test tool");
	});

	test("constructs resource URI from app name", () => {
		defineApp({ ...base, name: "my-app" }).register({} as never);
		expect(capturedResourceUri).toBe("ui://my-app/app.html");
	});

	test("sets resource URI in tool _meta", () => {
		defineApp(base).register({} as never);
		const meta = capturedToolOptions?._meta as {
			ui: { resourceUri: string };
		};
		expect(meta.ui.resourceUri).toBe("ui://test-tool/app.html");
	});

	test("defaults inputSchema to empty object", () => {
		defineApp(base).register({} as never);
		expect(capturedToolOptions?.inputSchema).toEqual({});
	});

	test("passes custom inputSchema through", () => {
		const schema = { foo: "bar" };
		defineApp({ ...base, inputSchema: schema }).register({} as never);
		expect(capturedToolOptions?.inputSchema).toEqual(schema);
	});

	test("wraps string handler result in text content", async () => {
		defineApp({ ...base, handler: async () => "hello world" }).register(
			{} as never,
		);
		const result = await capturedToolHandler?.({});
		expect(result).toEqual({
			content: [{ type: "text", text: "hello world" }],
		});
	});

	test("passes array handler result through", async () => {
		const content = [{ type: "text", text: "custom" }];
		defineApp({ ...base, handler: async () => content }).register({} as never);
		const result = await capturedToolHandler?.({});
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
		await capturedToolHandler?.({ foo: "bar" });
		expect(received).toEqual({ foo: "bar" });
	});
});
