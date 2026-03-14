import { Hono } from "hono";
import { collectApps } from "./loader.ts";
import { createMcpHandler } from "./mcp.ts";

const app = new Hono();

app.all(
	"/mcp",
	createMcpHandler({
		name: "nanoapps",
		version: "0.1.0",
		registrations: await collectApps(),
	}),
);

app.get("/health", (c) => c.json({ status: "ok" }));

const purple = (s: string) => `\x1b[38;2;130;87;229m${s}\x1b[0m`;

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
