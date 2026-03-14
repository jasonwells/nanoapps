import { describe, expect, test } from "bun:test";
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
