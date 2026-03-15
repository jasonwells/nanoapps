import { execFile } from "node:child_process";
import { mkdir, readdir, rename } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface BuildOptions {
	/** Source directory containing app folders (e.g. "src/apps") */
	appsDir: string;
	/** Output directory (e.g. "dist") */
	outDir: string;
}

export async function buildApps(options: BuildOptions): Promise<void> {
	const { appsDir, outDir } = options;
	const entries = await readdir(appsDir, { withFileTypes: true });
	const appDirs = entries.filter((e) => e.isDirectory());

	for (const dir of appDirs) {
		const appPath = join(appsDir, dir.name);
		const appOutDir = join(outDir, dir.name);
		await mkdir(appOutDir, { recursive: true });

		// Build UI (index.html → app.html)
		const uiEntry = join(appPath, "ui", "index.html");
		try {
			await execFileAsync("bun", [
				"build",
				"--compile",
				"--target=browser",
				uiEntry,
				`--outdir=${appOutDir}`,
				"--minify",
			]);
			// Rename index.html → app.html to match resource URI convention
			const src = join(appOutDir, "index.html");
			const dest = join(appOutDir, "app.html");
			try {
				await rename(src, dest);
			} catch {
				// index.html may not exist if bun used a different output name
			}
			console.log(`  built: ${dir.name}/app.html`);
		} catch {
			console.warn(`  skip ui: ${dir.name} (no ui/index.html)`);
		}

		// Build tool (tool.ts → tool.js)
		const toolEntry = join(appPath, "tool.ts");
		try {
			await execFileAsync("bun", [
				"build",
				toolEntry,
				`--outdir=${appOutDir}`,
				"--target=bun",
				"--format=esm",
				"--packages=external",
			]);
			console.log(`  built: ${dir.name}/tool.js`);
		} catch {
			console.warn(`  skip tool: ${dir.name} (no tool.ts)`);
		}
	}
}
