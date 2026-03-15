#!/usr/bin/env bun
import { resolve } from "node:path";
import { buildApps, watchApps } from "./build.ts";

const args = process.argv.slice(2);
const command = args[0];

if (command === "build") {
	const positional = args.filter((a) => !a.startsWith("--"));
	const appsDir = resolve(positional[1] ?? "src/apps");
	const outDir = resolve(positional[2] ?? "dist");
	const shouldWatch = args.includes("--watch");

	console.log(`Building apps: ${appsDir} → ${outDir}`);

	if (shouldWatch) {
		await watchApps({ appsDir, outDir });
		// Keep process alive — watchApps runs in background
	} else {
		await buildApps({ appsDir, outDir });
		console.log("Done.");
	}
} else {
	console.error("Usage: nanoapps build [appsDir] [outDir] [--watch]");
	process.exit(1);
}
