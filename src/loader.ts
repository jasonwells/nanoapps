import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { RegisterFn } from "./define-app.ts";

const APPS_DIR = join(import.meta.dir, "apps");

/** Discovers all apps at startup and returns their register functions. */
export async function collectApps(): Promise<RegisterFn[]> {
  const entries = await readdir(APPS_DIR, { withFileTypes: true });
  const appDirs = entries.filter((e) => e.isDirectory());
  const fns: RegisterFn[] = [];

  for (const dir of appDirs) {
    let mod: Record<string, unknown>;
    try {
      mod = await import(join(APPS_DIR, dir.name, "tool.ts"));
    } catch {
      continue;
    }

    // defineApp() default export
    const def = mod.default as { register?: RegisterFn; name?: string } | undefined;
    if (def?.register) {
      fns.push(def.register);
      console.log(`  loaded app: ${def.name ?? dir.name}`);
    // legacy register() export
    } else if (typeof mod.register === "function") {
      fns.push(mod.register as RegisterFn);
      console.log(`  loaded app: ${dir.name}`);
    } else {
      console.warn(`  app ${dir.name}/tool.ts has no register or default export`);
    }
  }

  return fns;
}
