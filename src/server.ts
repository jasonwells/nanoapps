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

console.log("nanoapps server running on http://localhost:3000");

export default {
	port: 3000,
	fetch: app.fetch,
	idleTimeout: 0,
};
