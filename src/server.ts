import { join } from "node:path";
import { Hono } from "hono";
import { logger } from "hono/logger";
import { printBanner } from "./banner.ts";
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

printBanner("http://localhost:3000");

export default {
	port: 3000,
	fetch: app.fetch,
	idleTimeout: 0,
};
