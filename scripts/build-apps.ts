/**
 * Builds each nanoapp's UI into a single self-contained HTML file
 * and transpiles tool.ts into tool.js for runtime loading.
 */
import { mkdir, readdir, rename } from "node:fs/promises";
import { join } from "node:path";

const APPS_DIR = join(import.meta.dir, "..", "src", "apps");
const DIST_DIR = join(import.meta.dir, "..", "dist");

const entries = await readdir(APPS_DIR, { withFileTypes: true });
const appDirs = entries.filter((e) => e.isDirectory());

for (const dir of appDirs) {
	const outdir = join(DIST_DIR, dir.name);
	await mkdir(outdir, { recursive: true });

	// Build UI HTML
	const uiEntry = join(APPS_DIR, dir.name, "ui", "index.html");
	if (await Bun.file(uiEntry).exists()) {
		// Use CLI for --compile --target=browser (single-file inlined HTML)
		const proc = Bun.spawnSync([
			"bun",
			"build",
			"--compile",
			"--target=browser",
			uiEntry,
			`--outdir=${outdir}`,
			"--minify",
		]);

		if (proc.exitCode === 0) {
			// Rename index.html to app.html to match resource URI convention
			const src = join(outdir, "index.html");
			const dest = join(outdir, "app.html");
			if (await Bun.file(src).exists()) {
				await rename(src, dest);
			}
			console.log(`built: ${dir.name}/app.html`);
		} else {
			console.error(`failed: ${dir.name}/app.html`, proc.stderr.toString());
		}
	}

	// Transpile tool.ts -> tool.js
	const toolEntry = join(APPS_DIR, dir.name, "tool.ts");
	if (await Bun.file(toolEntry).exists()) {
		const result = await Bun.build({
			entrypoints: [toolEntry],
			outdir,
			target: "bun",
			format: "esm",
			packages: "external",
		});
		if (result.success) {
			console.log(`built: ${dir.name}/tool.js`);
		} else {
			console.error(`failed: ${dir.name}/tool.js`, result.logs);
		}
	}
}
