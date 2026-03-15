import { access, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { RegisterFn } from "./define-app.ts";

const APPS_DIR = process.env.NANOAPPS_DIR ?? join(import.meta.dir, "apps");

/** Discovers all apps at startup and returns their register functions. */
export async function collectApps(appsDir = APPS_DIR): Promise<RegisterFn[]> {
	const entries = await readdir(appsDir, { withFileTypes: true });
	const appDirs = entries.filter((e) => e.isDirectory());
	const fns: RegisterFn[] = [];

	for (const dir of appDirs) {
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
				continue;
			}
		}

		// Check for co-located app.html
		let htmlDir: string | undefined;
		try {
			await access(join(dirPath, "app.html"));
			htmlDir = dirPath;
		} catch {
			// no co-located HTML — use default path
		}

		// defineApp() default export
		const def = mod.default as
			| { register?: RegisterFn; name?: string }
			| undefined;
		if (def?.register) {
			const originalRegister = def.register as (
				server: Parameters<RegisterFn>[0],
				htmlDir?: string,
			) => void;
			fns.push(
				htmlDir ? (server) => originalRegister(server, htmlDir) : def.register,
			);
			console.log(`  loaded app: ${def.name ?? dir.name}`);
			// legacy register() export
		} else if (typeof mod.register === "function") {
			fns.push(mod.register as RegisterFn);
			console.log(`  loaded app: ${dir.name}`);
		} else {
			console.warn(`  app ${dir.name} has no register or default export`);
		}
	}

	return fns;
}
