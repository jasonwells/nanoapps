```
 ███╗   ██╗ █████╗ ███╗   ██╗ ██████╗  █████╗ ██████╗ ██████╗ ███████╗
 ████╗  ██║██╔══██╗████╗  ██║██╔═══██╗██╔══██╗██╔══██╗██╔══██╗██╔════╝
 ██╔██╗ ██║███████║██╔██╗ ██║██║   ██║███████║██████╔╝██████╔╝███████╗
 ██║╚██╗██║██╔══██║██║╚██╗██║██║   ██║██╔══██║██╔═══╝ ██╔═══╝ ╚════██║
 ██║ ╚████║██║  ██║██║ ╚████║╚██████╔╝██║  ██║██║     ██║     ███████║
 ╚═╝  ╚═══╝╚═╝  ╚═╝╚═╝  ╚═══╝ ╚═════╝ ╚═╝  ╚═╝╚═╝     ╚═╝     ╚══════╝
```

An MCP Apps server built with [Bun](https://bun.sh) and [Hono](https://hono.dev). Each "nanoapp" is a self-contained MCP tool with an interactive HTML UI that renders inline in MCP-compatible clients.

## Quick start

```bash
mise install              # install Bun 1.3.10
bun install               # install dependencies
bun run build:apps        # build app UIs into single HTML files
bun run dev               # start dev server with watch mode
```

The server starts at `http://localhost:3000`. Connect any MCP client to `http://localhost:3000/mcp`.

## How it works

Each nanoapp lives in `src/apps/<name>/` with up to two parts:

- **`tool.ts`** — server-side logic using `defineApp()`, which registers the MCP tool (and optionally its UI resource)
- **`ui/`** *(optional)* — HTML, TypeScript, and CSS bundled into a single self-contained HTML file by Bun

The server supports both **stateful** (session-based) and **stateless** (per-request) MCP connections on a single `/mcp` endpoint.

## Adding a new app

```ts
// src/apps/my-app/tool.ts
import { defineApp } from "../../define-app.ts";

export default defineApp({
  name: "my-app",
  title: "My App",
  description: "What the tool does.",
  handler: async (args) => {
    return "text response";
  },
});
```

Add a `ui/` folder with `index.html`, `app.ts`, and `styles.css` for an interactive UI, then run `bun run build:apps`.

### Tool-only apps

Apps don't need a UI. Just omit the `ui/` directory — the tool registers without a resource:

```ts
// src/apps/guid/tool.ts
import { defineApp } from "../../define-app.ts";

export default defineApp({
  name: "guid",
  title: "GUID Generator",
  description: "Generate a random GUID/UUID v4.",
  handler: async () => crypto.randomUUID(),
});
```

### Multi-tool apps

Multiple tools can share a single UI by passing a `tools` array. Each tool name is auto-prefixed with the app name:

```ts
// src/apps/kanban/tool.ts
import { defineApp } from "../../define-app.ts";
import { z } from "zod";

export default defineApp({
  name: "kanban",
  title: "Kanban Board",
  tools: [
    {
      name: "list_tasks",
      description: "List all tasks on the board",
      handler: async () => JSON.stringify({ board: {} }),
    },
    {
      name: "add_task",
      description: "Add a new task",
      inputSchema: { title: z.string() },
      handler: async (args) => JSON.stringify({ added: args.title }),
    },
  ],
});
// Registers: kanban_list_tasks, kanban_add_task
```

Multi-tool apps work with or without a UI. See `src/apps/kanban/` for a full working example.

## Scripts

| Command | Description |
|---------|-------------|
| `bun run dev` | Build watcher + dev server |
| `bun run build:apps` | Build all apps (tools + UIs) into dist/ |
| `bun run start` | Production server |
| `bun test` | Run tests |
| `bun run check` | Lint with Biome |
| `bun run fix` | Lint + autofix with Biome |
| `bun run inspector` | Launch MCP protocol inspector |
| `bun run docker:build` | Build Docker image |
| `bun run docker:run` | Run Docker container on port 3000 |

## Docker

```bash
docker build -t nanoapps .
docker run -p 3000:3000 nanoapps
```

## Using as a package

Nanoapps can be used as a library in your own project. The core handler is framework-agnostic (standard `Request` / `Response`), with a Hono adapter available as a subpath export.

### Install

```bash
bun add nanoapps
```

### Define an app

```ts
import { defineApp } from "nanoapps";
import { z } from "zod";

const myApp = defineApp({
  name: "greet",
  title: "Greeter",
  description: "Greets someone by name.",
  inputSchema: { name: z.string() },
  handler: async (args) => `Hello, ${args.name}!`,
});
```

### Tool-only apps

```ts
import { defineApp } from "nanoapps";

const guid = defineApp({
  name: "guid",
  title: "GUID Generator",
  description: "Generate a random GUID/UUID v4.",
  handler: async () => crypto.randomUUID(),
});
// No UI resource — just a tool
```

### Multi-tool apps

```ts
import { defineApp } from "nanoapps";
import { z } from "zod";

const kanban = defineApp({
  name: "kanban",
  title: "Kanban Board",
  tools: [
    {
      name: "list_tasks",
      description: "List all tasks",
      handler: async () => JSON.stringify({ board: {} }),
    },
    {
      name: "add_task",
      description: "Add a task",
      inputSchema: { title: z.string() },
      handler: async (args) => JSON.stringify({ added: args.title }),
    },
  ],
});
// Registers tools: kanban_list_tasks, kanban_add_task
// Both share a single UI resource: ui://kanban/app.html
```

### Build apps

Build tool.ts and UI into self-contained dist directories:

```bash
bunx nanoapps build                       # defaults: src/apps → dist
bunx nanoapps build src/apps dist         # explicit paths
bunx nanoapps build --watch               # watch mode — rebuild on file changes
bunx nanoapps build --standalone          # bundle all deps into tool.js
```

By default, built `tool.js` files keep npm packages as external imports (resolved from your `node_modules`). Use `--standalone` to bundle everything into each `tool.js` so the output has no runtime dependencies.

Or use the programmatic API:

```ts
import { buildApps, watchApps } from "nanoapps/build";

// One-shot build
await buildApps({ appsDir: "src/apps", outDir: "dist" });

// Standalone — bundle all deps into tool.js
await buildApps({ appsDir: "src/apps", outDir: "dist", standalone: true });

// Watch mode — returns a handle to stop watching
const handle = await watchApps({ appsDir: "src/apps", outDir: "dist" });
// handle.close() to stop
```

### Run without a server file

Serve your built apps directly from the CLI — no server code needed:

```bash
bunx nanoapps run                         # serves from ./dist on port 3000
bunx nanoapps run ./my-apps               # custom apps directory
bunx nanoapps run --port 8080             # custom port
```

This starts a server with `/mcp` and `/health` endpoints. The apps directory can also be set via `NANOAPPS_DIR` or `PORT` environment variables.

### Auto-discover apps with `collectApps`

Load all apps from a directory (pre-built or source):

```ts
import { collectApps } from "nanoapps";

// Load pre-built apps from dist/ (tool.js + app.html co-located)
const registrations = await collectApps("./dist");

// Load source tools from src/apps/ with built HTML from dist/
const registrations = await collectApps({
  appsDir: "./src/apps",
  distDir: "./dist",
});
```

### Mount with Hono

```ts
import { Hono } from "hono";
import { collectApps } from "nanoapps";
import { mcpHandler } from "nanoapps/hono";

const app = new Hono();

app.all("/mcp", mcpHandler({
  name: "my-server",
  version: "1.0.0",
  registrations: await collectApps("./dist"),
}));

export default { port: 3000, fetch: app.fetch };
```

### Mount with any framework

The core `createMcpHandler` returns a `(request: Request) => Promise<Response>` function that works with any framework that supports the Web Standard Request/Response API.

```ts
import { createMcpHandler, collectApps } from "nanoapps";

const handler = createMcpHandler({
  name: "my-server",
  version: "1.0.0",
  registrations: await collectApps("./dist"),
});

Bun.serve({ port: 3000, fetch: handler });
```

## Testing

```bash
bun test
```

See [docs/testing.md](docs/testing.md) for test structure and writing tests, and [docs/curl-testing.md](docs/curl-testing.md) for manual testing with curl.
