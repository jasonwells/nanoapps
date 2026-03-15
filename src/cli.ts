#!/usr/bin/env bun
import { resolve } from "node:path";

const args = process.argv.slice(2);
const command = args[0];

function getFlag(name: string): string | undefined {
	const idx = args.indexOf(`--${name}`);
	return idx !== -1 ? args[idx + 1] : undefined;
}

if (command === "build") {
	const { buildApps, watchApps } = await import("./build.ts");
	const positional = args.filter((a) => !a.startsWith("--"));
	const appsDir = resolve(positional[1] ?? "src/apps");
	const outDir = resolve(positional[2] ?? "dist");
	const shouldWatch = args.includes("--watch");
	const standalone = args.includes("--standalone");

	console.log(
		`Building apps: ${appsDir} → ${outDir}${standalone ? " (standalone)" : ""}`,
	);

	if (shouldWatch) {
		await watchApps({ appsDir, outDir, standalone });
		// Keep process alive — watchApps runs in background
	} else {
		await buildApps({ appsDir, outDir, standalone });
		console.log("Done.");
	}
} else if (command === "run") {
	const { collectApps } = await import("./loader.ts");
	const { createMcpHandler } = await import("./mcp.ts");
	const { printBanner } = await import("./banner.ts");

	const positional = args.filter((a) => !a.startsWith("--"));
	const appsDir = resolve(positional[1] ?? process.env.NANOAPPS_DIR ?? "dist");
	const port = Number(getFlag("port") ?? process.env.PORT ?? 3000);

	const registrations = await collectApps(appsDir);
	const handler = createMcpHandler({
		name: "nanoapps",
		version: "0.1.0",
		registrations,
	});

	printBanner(`http://localhost:${port}`);

	Bun.serve({
		port,
		idleTimeout: 0,
		fetch(req) {
			const url = new URL(req.url);
			if (url.pathname === "/mcp") return handler(req);
			if (url.pathname === "/health") return Response.json({ status: "ok" });
			return new Response("Not Found", { status: 404 });
		},
	});
} else {
	console.error(
		"Usage:\n  nanoapps build [appsDir] [outDir] [--watch] [--standalone]\n  nanoapps run [appsDir] [--port 3000]",
	);
	process.exit(1);
}
