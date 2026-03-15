import { join } from "node:path";
import { Hono } from "hono";
import { logger } from "hono/logger";
import { mcpHandler } from "./hono.ts";
import { collectApps } from "./loader.ts";

const app = new Hono();

app.use(logger());

app.all(
	"/mcp",
	mcpHandler({
		name: "nanoapps",
		version: "0.1.0",
		registrations: await collectApps({
			distDir: join(import.meta.dir, "..", "dist"),
		}),
	}),
);

app.get("/health", (c) => c.json({ status: "ok" }));

const noColor = "NO_COLOR" in process.env;
const purple = (s: string) =>
	noColor ? s : `\x1b[38;2;130;87;229m${s}\x1b[0m`;

console.log(
	purple(`
 ███╗   ██╗ █████╗ ███╗   ██╗ ██████╗  █████╗ ██████╗ ██████╗ ███████╗
 ████╗  ██║██╔══██╗████╗  ██║██╔═══██╗██╔══██╗██╔══██╗██╔══██╗██╔════╝
 ██╔██╗ ██║███████║██╔██╗ ██║██║   ██║███████║██████╔╝██████╔╝███████╗
 ██║╚██╗██║██╔══██║██║╚██╗██║██║   ██║██╔══██║██╔═══╝ ██╔═══╝ ╚════██║
 ██║ ╚████║██║  ██║██║ ╚████║╚██████╔╝██║  ██║██║     ██║     ███████║
 ╚═╝  ╚═══╝╚═╝  ╚═╝╚═╝  ╚═══╝ ╚═════╝ ╚═╝  ╚═╝╚═╝     ╚═╝     ╚══════╝
`),
);
console.log(purple(" ➜  http://localhost:3000\n"));

export default {
	port: 3000,
	fetch: app.fetch,
	idleTimeout: 0,
};
