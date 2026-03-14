import { access, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { RegisterFn } from "./define-app.ts";

const DEFAULT_APPS_DIR =
	process.env.NANOAPPS_DIR ?? join(import.meta.dir, "apps");

export interface CollectAppsOptions {
	/** Directory containing app folders to load (default: NANOAPPS_DIR or src/apps) */
	appsDir?: string;
	/** Directory containing built HTML when loading source tools (e.g. "dist") */
	distDir?: string;
}

/** Discovers all apps at startup and returns their register functions. */
export async function collectApps(
	options?: string | CollectAppsOptions,
): Promise<RegisterFn[]> {
	const appsDir =
		typeof options === "string"
			? options
			: (options?.appsDir ?? DEFAULT_APPS_DIR);
	const distDir = typeof options === "string" ? undefined : options?.distDir;

	const entries = await readdir(appsDir, { withFileTypes: true });
	const appDirs = entries.filter((e) => e.isDirectory());

	const results = await Promise.all(
		appDirs.map(async (dir) => {
			const dirPath = join(appsDir, dir.name);

			// Try tool.js first (pre-built), then tool.ts (source)
			let mod: Record<string, unknown>;
			try {
				mod = await import(join(dirPath, "tool.js"));
			} catch {
				try {
					mod = await import(join(dirPath, "tool.ts"));
				} catch (err) {
					console.error(`  failed to load app: ${dir.name}`, err);
					return null;
				}
			}

			// Check for co-located app.html first
			let htmlDir: string | false | undefined;
			try {
				await access(join(dirPath, "app.html"));
				htmlDir = dirPath;
			} catch {
				// No co-located HTML — check distDir fallback
				if (distDir) {
					try {
						await access(join(distDir, dir.name, "app.html"));
						htmlDir = join(distDir, dir.name);
					} catch {
						// no HTML anywhere — tool-only app
						htmlDir = false;
					}
				} else {
					htmlDir = false;
				}
			}

			// defineApp() default export
			const def = mod.default as
				| { register?: RegisterFn; name?: string }
				| undefined;
			if (def?.register) {
				const originalRegister = def.register as (
					server: Parameters<RegisterFn>[0],
					htmlDir?: string | false,
				) => void;
				console.log(`  loaded app: ${def.name ?? dir.name}`);
				return ((server: Parameters<RegisterFn>[0]) =>
					originalRegister(server, htmlDir)) as RegisterFn;
			}
			// legacy register() export
			if (typeof mod.register === "function") {
				console.log(`  loaded app: ${dir.name}`);
				return mod.register as RegisterFn;
			}
			console.warn(`  app ${dir.name} has no register or default export`);
			return null;
		}),
	);

	return results.filter((fn): fn is RegisterFn => fn !== null);
}
