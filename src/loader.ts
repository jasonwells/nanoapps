import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { RegisterFn } from "./define-app.ts";

const DEFAULT_APPS_DIR = join(import.meta.dir, "..", "dist");
const APPS_DIR = process.env.NANOAPPS_DIR ?? DEFAULT_APPS_DIR;

/** Discovers all apps at startup and returns their register functions. */
export async function collectApps(appsDir = APPS_DIR): Promise<RegisterFn[]> {
	const entries = await readdir(appsDir, { withFileTypes: true });
	const appDirs = entries.filter((e) => e.isDirectory());
	const fns: RegisterFn[] = [];

	for (const dir of appDirs) {
		const toolDir = join(appsDir, dir.name);
		let mod: Record<string, unknown>;
		try {
			mod = await import(join(toolDir, "tool.js"));
		} catch (err) {
			console.error(`  failed to load app: ${dir.name}`, err);
			continue;
		}

		// defineApp() default export
		const def = mod.default as
			| { register?: RegisterFn; name?: string }
			| undefined;
		if (def?.register) {
			const register = def.register;
			fns.push((server) => register(server, toolDir));
			console.log(`  loaded app: ${def.name ?? dir.name}`);
			// legacy register() export
		} else if (typeof mod.register === "function") {
			const register = mod.register as RegisterFn;
			fns.push((server) => register(server, toolDir));
			console.log(`  loaded app: ${dir.name}`);
		} else {
			console.warn(
				`  app ${dir.name}/tool.js has no register or default export`,
			);
		}
	}

	return fns;
}
