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

Each nanoapp lives in `src/apps/<name>/` with two parts:

- **`tool.ts`** — server-side logic using `defineApp()`, which registers the MCP tool and its UI resource
- **`ui/`** — HTML, TypeScript, and CSS bundled into a single self-contained HTML file by Bun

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

Create a `ui/` folder with `index.html`, `app.ts`, and `styles.css`. Then run `bun run build:apps`.

## Scripts

| Command | Description |
|---------|-------------|
| `bun run dev` | Dev server with watch mode |
| `bun run build:apps` | Build all app UIs into single HTML files |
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

## Testing

```bash
bun test
```

See [docs/testing.md](docs/testing.md) for test structure and writing tests, and [docs/curl-testing.md](docs/curl-testing.md) for manual testing with curl.
