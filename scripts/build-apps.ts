/**
 * Builds each nanoapp's UI into a single self-contained HTML file
 * using Bun's HTML bundler with --compile --target=browser.
 */
import { readdir, mkdir, rename } from "node:fs/promises";
import { join } from "node:path";

const APPS_DIR = join(import.meta.dir, "..", "src", "apps");
const DIST_DIR = join(import.meta.dir, "..", "dist");

const entries = await readdir(APPS_DIR, { withFileTypes: true });
const appDirs = entries.filter((e) => e.isDirectory());

for (const dir of appDirs) {
  const uiEntry = join(APPS_DIR, dir.name, "ui", "index.html");
  const file = Bun.file(uiEntry);

  if (await file.exists()) {
    const outdir = join(DIST_DIR, dir.name);
    await mkdir(outdir, { recursive: true });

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
      console.error(`failed: ${dir.name}`, proc.stderr.toString());
    }
  }
}
