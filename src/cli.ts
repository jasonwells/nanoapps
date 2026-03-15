#!/usr/bin/env bun
import { resolve } from "node:path";
import { buildApps } from "./build.ts";

const [command] = process.argv.slice(2);

if (command === "build") {
	const appsDir = resolve(process.argv[3] ?? "src/apps");
	const outDir = resolve(process.argv[4] ?? "dist");
	console.log(`Building apps: ${appsDir} → ${outDir}`);
	await buildApps({ appsDir, outDir });
	console.log("Done.");
} else {
	console.error(`Usage: nanoapps build [appsDir] [outDir]`);
	process.exit(1);
}
