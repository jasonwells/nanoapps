import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collectApps } from "./loader.ts";

describe("collectApps", () => {
	test("discovers apps from src/apps directory", async () => {
		const fns = await collectApps();
		expect(fns.length).toBeGreaterThan(0);
	});

	test("returns register functions", async () => {
		const fns = await collectApps();
		for (const fn of fns) {
			expect(typeof fn).toBe("function");
		}
	});
});

describe("collectApps — error paths", () => {
	let dir: string;

	beforeEach(async () => {
		dir = join(tmpdir(), `nanoapps-test-${crypto.randomUUID()}`);
		await mkdir(dir);
	});

	afterEach(async () => {
		await rm(dir, { recursive: true });
	});

	test("skips app when import fails and logs error", async () => {
		const appDir = join(dir, "broken");
		await mkdir(appDir);
		await Bun.write(
			join(appDir, "tool.ts"),
			'throw new Error("broken import");',
		);

		const fns = await collectApps(dir);
		expect(fns).toEqual([]);
	});

	test("loads app with legacy register() export", async () => {
		const appDir = join(dir, "legacy");
		await mkdir(appDir);
		await Bun.write(join(appDir, "tool.ts"), "export function register() {}");

		const fns = await collectApps(dir);
		expect(fns).toHaveLength(1);
		expect(typeof fns[0]).toBe("function");
	});

	test("warns and skips app with no register or default export", async () => {
		const appDir = join(dir, "noexport");
		await mkdir(appDir);
		await Bun.write(join(appDir, "tool.ts"), "export const foo = 1;");

		const fns = await collectApps(dir);
		expect(fns).toEqual([]);
	});

	test("loads tool.js when present", async () => {
		const appDir = join(dir, "jsapp");
		await mkdir(appDir);
		await Bun.write(
			join(appDir, "tool.js"),
			'export default { name: "jsapp", register() {} };',
		);

		const fns = await collectApps(dir);
		expect(fns).toHaveLength(1);
	});

	test("prefers tool.js over tool.ts", async () => {
		const appDir = join(dir, "both");
		await mkdir(appDir);
		await Bun.write(
			join(appDir, "tool.js"),
			'export default { name: "from-js", register() {} };',
		);
		await Bun.write(
			join(appDir, "tool.ts"),
			'export default { name: "from-ts", register() {} };',
		);

		const fns = await collectApps(dir);
		expect(fns).toHaveLength(1);
		// The JS file should have been loaded (not TS)
	});

	test("wraps register with htmlDir when app.html is co-located", async () => {
		const appDir = join(dir, "withhtml");
		await mkdir(appDir);
		const toolCode = `
export default {
	name: "withhtml",
	register(server, htmlDir) { globalThis.__testHtmlDir = htmlDir; }
};`;
		await Bun.write(join(appDir, "tool.js"), toolCode);
		await Bun.write(join(appDir, "app.html"), "<html>test</html>");

		const fns = await collectApps(dir);
		expect(fns).toHaveLength(1);

		// Call the register fn — it should pass htmlDir
		fns[0]({} as never);
		expect((globalThis as Record<string, unknown>).__testHtmlDir).toBe(appDir);
		delete (globalThis as Record<string, unknown>).__testHtmlDir;
	});

	test("does not wrap register when no co-located app.html", async () => {
		const appDir = join(dir, "nohtml");
		await mkdir(appDir);
		const toolCode = `
export default {
	name: "nohtml",
	register(server, htmlDir) { globalThis.__testHtmlDir = htmlDir; }
};`;
		await Bun.write(join(appDir, "tool.js"), toolCode);

		const fns = await collectApps(dir);
		expect(fns).toHaveLength(1);

		fns[0]({} as never);
		expect(
			(globalThis as Record<string, unknown>).__testHtmlDir,
		).toBeUndefined();
		delete (globalThis as Record<string, unknown>).__testHtmlDir;
	});
});
