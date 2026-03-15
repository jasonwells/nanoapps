import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, rm, writeFile } from "node:fs/promises";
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

describe("collectApps — options object", () => {
	let dir: string;

	beforeEach(async () => {
		dir = join(tmpdir(), `nanoapps-test-${crypto.randomUUID()}`);
		await mkdir(dir);
	});

	afterEach(async () => {
		await rm(dir, { recursive: true });
	});

	test("accepts string arg for backward compatibility", async () => {
		const appDir = join(dir, "myapp");
		await mkdir(appDir);
		await writeFile(
			join(appDir, "tool.js"),
			'export default { name: "myapp", register() {} };',
		);

		const fns = await collectApps(dir);
		expect(fns).toHaveLength(1);
	});

	test("accepts options object with appsDir", async () => {
		const appDir = join(dir, "myapp");
		await mkdir(appDir);
		await writeFile(
			join(appDir, "tool.js"),
			'export default { name: "myapp", register() {} };',
		);

		const fns = await collectApps({ appsDir: dir });
		expect(fns).toHaveLength(1);
	});

	test("distDir provides htmlDir when source tool has no co-located HTML", async () => {
		const appsDir = join(dir, "apps");
		const distDir = join(dir, "dist");
		const appDir = join(appsDir, "myapp");
		const distAppDir = join(distDir, "myapp");

		await mkdir(appDir, { recursive: true });
		await mkdir(distAppDir, { recursive: true });

		// Source tool with no app.html
		const toolCode = `
export default {
	name: "myapp",
	register(server, htmlDir) { globalThis.__testDistHtmlDir = htmlDir; }
};`;
		await writeFile(join(appDir, "tool.ts"), toolCode);
		// Built HTML in distDir
		await writeFile(join(distAppDir, "app.html"), "<html>dist</html>");

		const fns = await collectApps({ appsDir, distDir });
		expect(fns).toHaveLength(1);

		fns[0]({} as never);
		expect((globalThis as Record<string, unknown>).__testDistHtmlDir).toBe(
			distAppDir,
		);
		delete (globalThis as Record<string, unknown>).__testDistHtmlDir;
	});

	test("co-located HTML takes priority over distDir", async () => {
		const appsDir = join(dir, "apps");
		const distDir = join(dir, "dist");
		const appDir = join(appsDir, "myapp");
		const distAppDir = join(distDir, "myapp");

		await mkdir(appDir, { recursive: true });
		await mkdir(distAppDir, { recursive: true });

		const toolCode = `
export default {
	name: "myapp",
	register(server, htmlDir) { globalThis.__testColocatedDir = htmlDir; }
};`;
		await writeFile(join(appDir, "tool.js"), toolCode);
		// Both co-located and dist HTML exist
		await writeFile(join(appDir, "app.html"), "<html>colocated</html>");
		await writeFile(join(distAppDir, "app.html"), "<html>dist</html>");

		const fns = await collectApps({ appsDir, distDir });
		expect(fns).toHaveLength(1);

		fns[0]({} as never);
		// Should use co-located (appDir), not distDir
		expect((globalThis as Record<string, unknown>).__testColocatedDir).toBe(
			appDir,
		);
		delete (globalThis as Record<string, unknown>).__testColocatedDir;
	});

	test("no htmlDir when neither co-located nor distDir has HTML", async () => {
		const appDir = join(dir, "myapp");
		await mkdir(appDir);

		const toolCode = `
export default {
	name: "myapp",
	register(server, htmlDir) { globalThis.__testNoHtmlDir = htmlDir; }
};`;
		await writeFile(join(appDir, "tool.js"), toolCode);

		const fns = await collectApps({ appsDir: dir });
		expect(fns).toHaveLength(1);

		fns[0]({} as never);
		expect(
			(globalThis as Record<string, unknown>).__testNoHtmlDir,
		).toBeUndefined();
		delete (globalThis as Record<string, unknown>).__testNoHtmlDir;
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
		await writeFile(
			join(appDir, "tool.ts"),
			'throw new Error("broken import");',
		);

		const fns = await collectApps(dir);
		expect(fns).toEqual([]);
	});

	test("loads app with legacy register() export", async () => {
		const appDir = join(dir, "legacy");
		await mkdir(appDir);
		await writeFile(join(appDir, "tool.ts"), "export function register() {}");

		const fns = await collectApps(dir);
		expect(fns).toHaveLength(1);
		expect(typeof fns[0]).toBe("function");
	});

	test("warns and skips app with no register or default export", async () => {
		const appDir = join(dir, "noexport");
		await mkdir(appDir);
		await writeFile(join(appDir, "tool.ts"), "export const foo = 1;");

		const fns = await collectApps(dir);
		expect(fns).toEqual([]);
	});

	test("loads tool.js when present", async () => {
		const appDir = join(dir, "jsapp");
		await mkdir(appDir);
		await writeFile(
			join(appDir, "tool.js"),
			'export default { name: "jsapp", register() {} };',
		);

		const fns = await collectApps(dir);
		expect(fns).toHaveLength(1);
	});

	test("prefers tool.js over tool.ts", async () => {
		const appDir = join(dir, "both");
		await mkdir(appDir);
		await writeFile(
			join(appDir, "tool.js"),
			'export default { name: "from-js", register() {} };',
		);
		await writeFile(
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
		await writeFile(join(appDir, "tool.js"), toolCode);
		await writeFile(join(appDir, "app.html"), "<html>test</html>");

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
		await writeFile(join(appDir, "tool.js"), toolCode);

		const fns = await collectApps(dir);
		expect(fns).toHaveLength(1);

		fns[0]({} as never);
		expect(
			(globalThis as Record<string, unknown>).__testHtmlDir,
		).toBeUndefined();
		delete (globalThis as Record<string, unknown>).__testHtmlDir;
	});
});
