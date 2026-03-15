import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApps } from "./build.ts";

describe("buildApps", () => {
	let srcDir: string;
	let outDir: string;

	beforeEach(async () => {
		const base = join(tmpdir(), `nanoapps-build-${crypto.randomUUID()}`);
		srcDir = join(base, "src");
		outDir = join(base, "dist");
		await mkdir(srcDir, { recursive: true });
		await mkdir(outDir, { recursive: true });
	});

	afterEach(async () => {
		await rm(join(srcDir, ".."), { recursive: true });
	});

	test("builds tool.ts into tool.js", async () => {
		const appDir = join(srcDir, "my-app");
		await mkdir(appDir);
		await Bun.write(
			join(appDir, "tool.ts"),
			'export default { name: "my-app", register() {} };',
		);

		await buildApps({ appsDir: srcDir, outDir });

		const files = await readdir(join(outDir, "my-app"));
		expect(files).toContain("tool.js");
	});

	test("builds ui/index.html into app.html", async () => {
		const appDir = join(srcDir, "my-app");
		const uiDir = join(appDir, "ui");
		await mkdir(uiDir, { recursive: true });
		await Bun.write(
			join(appDir, "tool.ts"),
			'export default { name: "my-app", register() {} };',
		);
		await Bun.write(
			join(uiDir, "index.html"),
			"<!DOCTYPE html><html><body>hello</body></html>",
		);

		await buildApps({ appsDir: srcDir, outDir });

		const files = await readdir(join(outDir, "my-app"));
		expect(files).toContain("app.html");
		expect(files).toContain("tool.js");
	});

	test("skips ui build when no ui/index.html exists", async () => {
		const appDir = join(srcDir, "no-ui");
		await mkdir(appDir);
		await Bun.write(
			join(appDir, "tool.ts"),
			'export default { name: "no-ui", register() {} };',
		);

		await buildApps({ appsDir: srcDir, outDir });

		const files = await readdir(join(outDir, "no-ui"));
		expect(files).toContain("tool.js");
		expect(files).not.toContain("app.html");
	});

	test("skips tool build when no tool.ts exists", async () => {
		const appDir = join(srcDir, "no-tool");
		const uiDir = join(appDir, "ui");
		await mkdir(uiDir, { recursive: true });
		await Bun.write(
			join(uiDir, "index.html"),
			"<!DOCTYPE html><html><body>hello</body></html>",
		);

		await buildApps({ appsDir: srcDir, outDir });

		const files = await readdir(join(outDir, "no-tool"));
		expect(files).toContain("app.html");
		expect(files).not.toContain("tool.js");
	});
});
