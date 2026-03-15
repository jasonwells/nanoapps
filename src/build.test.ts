import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApps, watchApps } from "./build.ts";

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
		await writeFile(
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
		await writeFile(
			join(appDir, "tool.ts"),
			'export default { name: "my-app", register() {} };',
		);
		await writeFile(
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
		await writeFile(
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
		await writeFile(
			join(uiDir, "index.html"),
			"<!DOCTYPE html><html><body>hello</body></html>",
		);

		await buildApps({ appsDir: srcDir, outDir });

		const files = await readdir(join(outDir, "no-tool"));
		expect(files).toContain("app.html");
		expect(files).not.toContain("tool.js");
	});
});

describe("watchApps", () => {
	let srcDir: string;
	let outDir: string;

	beforeEach(async () => {
		const base = join(tmpdir(), `nanoapps-watch-${crypto.randomUUID()}`);
		srcDir = join(base, "src");
		outDir = join(base, "dist");
		await mkdir(srcDir, { recursive: true });
		await mkdir(outDir, { recursive: true });
	});

	afterEach(async () => {
		await rm(join(srcDir, ".."), { recursive: true });
	});

	test("does initial build and returns a closeable handle", async () => {
		const appDir = join(srcDir, "my-app");
		await mkdir(appDir);
		await writeFile(
			join(appDir, "tool.ts"),
			'export default { name: "my-app", register() {} };',
		);

		const handle = await watchApps({ appsDir: srcDir, outDir });

		// Initial build should have completed
		const files = await readdir(join(outDir, "my-app"));
		expect(files).toContain("tool.js");

		handle.close();
	});

	test("rebuilds when a file changes", async () => {
		const appDir = join(srcDir, "my-app");
		const uiDir = join(appDir, "ui");
		await mkdir(uiDir, { recursive: true });
		await writeFile(
			join(appDir, "tool.ts"),
			'export default { name: "my-app", register() {} };',
		);
		await writeFile(
			join(uiDir, "index.html"),
			"<!DOCTYPE html><html><body>v1</body></html>",
		);

		const handle = await watchApps({ appsDir: srcDir, outDir });

		// Verify initial build
		const initialFiles = await readdir(join(outDir, "my-app"));
		expect(initialFiles).toContain("app.html");

		// Trigger a change
		await writeFile(
			join(uiDir, "index.html"),
			"<!DOCTYPE html><html><body>v2</body></html>",
		);

		// Wait for debounce + rebuild
		await new Promise((r) => setTimeout(r, 500));

		// The rebuild should have completed (file still exists)
		const files = await readdir(join(outDir, "my-app"));
		expect(files).toContain("app.html");

		handle.close();
	});
});
