import { beforeEach, describe, expect, mock, test } from "bun:test";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

type ToolHandler = (
	args: Record<string, unknown>,
) => Promise<{ content: unknown[]; isError?: boolean }>;

type ResourceHandler = () => Promise<{
	contents: { uri: string; mimeType: string; text: string }[];
}>;

let capturedToolName: string | undefined;
let capturedToolOptions: Record<string, unknown> | undefined;
let capturedToolHandler: ToolHandler | undefined;
let capturedResourceUri: string | undefined;
let capturedResourceHandler: ResourceHandler | undefined;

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
	registerAppResource: (
		_server: unknown,
		uri: string,
		_name: string,
		_options: unknown,
		handler: ResourceHandler,
	) => {
		capturedResourceUri = uri;
		capturedResourceHandler = handler;
	},
	RESOURCE_MIME_TYPE: "text/html;profile=mcp-app",
}));

const { defineApp } = await import("./define-app.ts");

beforeEach(() => {
	capturedToolName = undefined;
	capturedToolOptions = undefined;
	capturedToolHandler = undefined;
	capturedResourceUri = undefined;
	capturedResourceHandler = undefined;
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

	test("returns isError when handler throws an Error", async () => {
		defineApp({
			...base,
			handler: async () => {
				throw new Error("boom");
			},
		}).register({} as never);
		const result = await capturedToolHandler?.({});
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
		const result = await capturedToolHandler?.({});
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
		// When no htmlDir is passed, defineApp falls back to join(import.meta.dir, "app.html").
		// Since import.meta.dir for the test module is src/, and there's no app.html there,
		// this should fail gracefully (same as "missing HTML" test).
		defineApp(base).register({} as never);
		const result = await capturedResourceHandler?.();
		// The co-located fallback tries import.meta.dir/app.html which doesn't exist
		expect(result?.contents[0].mimeType).toBe("text/plain");
		expect(result?.contents[0].text).toMatch(/Error loading UI:/);
	});
});
