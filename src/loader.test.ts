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
});
