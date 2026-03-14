import { execFile } from "node:child_process";
import { mkdir, readdir, rename, watch } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface BuildOptions {
	/** Source directory containing app folders (e.g. "src/apps") */
	appsDir: string;
	/** Output directory (e.g. "dist") */
	outDir: string;
	/** Bundle all npm dependencies into tool.js (default: false — keeps them as external imports) */
	standalone?: boolean;
}

export async function buildApps(options: BuildOptions): Promise<void> {
	const { appsDir, outDir, standalone } = options;
	const entries = await readdir(appsDir, { withFileTypes: true });
	const appDirs = entries.filter((e) => e.isDirectory());

	await Promise.all(
		appDirs.map((dir) => buildApp(appsDir, outDir, dir.name, standalone)),
	);
}

async function buildApp(
	appsDir: string,
	outDir: string,
	appName: string,
	standalone?: boolean,
): Promise<void> {
	const appPath = join(appsDir, appName);
	const appOutDir = join(outDir, appName);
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
		console.log(`  built: ${appName}/app.html`);
	} catch {
		console.warn(`  skip ui: ${appName} (no ui/index.html)`);
	}

	// Build tool (tool.ts → tool.js)
	const toolEntry = join(appPath, "tool.ts");
	const toolArgs = [
		"build",
		toolEntry,
		`--outdir=${appOutDir}`,
		"--target=bun",
		"--format=esm",
		...(standalone ? [] : ["--packages=external"]),
	];
	try {
		await execFileAsync("bun", toolArgs);
		console.log(`  built: ${appName}/tool.js`);
	} catch {
		console.warn(`  skip tool: ${appName} (no tool.ts)`);
	}
}

export interface WatchHandle {
	close(): void;
}

/**
 * Watch the appsDir for changes and rebuild affected apps.
 * Returns a handle with `close()` to stop watching.
 */
export async function watchApps(options: BuildOptions): Promise<WatchHandle> {
	const { appsDir, outDir, standalone } = options;

	// Initial full build
	await buildApps(options);

	let debounceTimer: ReturnType<typeof setTimeout> | undefined;
	const pendingApps = new Set<string>();
	let closed = false;

	const ac = new AbortController();

	(async () => {
		try {
			const watcher = watch(appsDir, { recursive: true, signal: ac.signal });
			for await (const event of watcher) {
				if (closed) break;
				if (!event.filename) continue;

				// Extract the app name (first path segment under appsDir)
				const appName = relative(".", event.filename).split(sep)[0];
				if (!appName) continue;

				pendingApps.add(appName);

				if (debounceTimer) clearTimeout(debounceTimer);
				debounceTimer = setTimeout(async () => {
					const apps = [...pendingApps];
					pendingApps.clear();
					for (const name of apps) {
						console.log(`\n  rebuilding: ${name}`);
						try {
							await buildApp(appsDir, outDir, name, standalone);
						} catch (err) {
							console.error(`  rebuild failed: ${name}`, err);
						}
					}
				}, 100);
			}
		} catch (err) {
			// AbortError is expected on close()
			if (err instanceof Error && err.name !== "AbortError") {
				throw err;
			}
		}
	})();

	console.log(`  watching: ${appsDir}`);

	return {
		close() {
			closed = true;
			if (debounceTimer) clearTimeout(debounceTimer);
			ac.abort();
		},
	};
}
