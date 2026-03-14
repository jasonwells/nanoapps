# Developer Guide

Guidelines for contributing to nanoapps — whether using Claude, another AI assistant, or working manually.

## Architecture

- Each app is fully self-contained in `src/apps/<name>/`
- The loader (`src/loader.ts`) auto-discovers apps at startup — no manual registration needed
- UIs are built into single HTML files using Bun's HTML bundler, then served as MCP resources
- The server exposes a single `/mcp` endpoint supporting both stateful (session) and stateless MCP connections
- `src/mcp.ts` encapsulates all session/transport management via `createMcpHandler()` — framework-agnostic (`Request` → `Response`)
- `src/hono.ts` provides `mcpHandler()`, a thin Hono adapter over `createMcpHandler()`
- `src/define-app.ts` provides `defineApp()` which handles all MCP registration boilerplate
- `defineApp()` supports single-tool, multi-tool, and tool-only (no UI) apps — the loader auto-detects based on whether `app.html` exists
- `src/build.ts` exports `buildApps()` and `watchApps()` for compiling apps (tool.ts → tool.js, ui/ → app.html)
- `src/cli.ts` is the CLI entry point (`nanoapps build`, `nanoapps run`) — dogfooded by `bun run build:apps`
- `src/banner.ts` provides `printBanner(url)` — shared ASCII banner used by `server.ts` and `cli.ts run`
- `src/index.ts` is the package entry point — exports `defineApp`, `createMcpHandler`, `collectApps`, `AuthInfo`, `ToolContext`, and types
- Package subpath `nanoapps/hono` exports the Hono adapter
- Package subpath `nanoapps/build` exports `buildApps` and `watchApps` for consumers to build their apps

## Commands

```bash
mise install             # Install Bun 1.3.10 via mise
bun install              # Install dependencies
bun run build:apps       # Build all apps (tool.ts → tool.js + ui/ → app.html) into dist/
bun run dev              # Build watcher + dev server (http://localhost:3000)
bun run start            # Production server
bun test                 # Run tests (Bun test runner)
bun run check            # Lint (Biome)
bun run fix              # Lint + autofix (Biome)
```

### CLI (`nanoapps` / `bunx nanoapps`)

```bash
nanoapps build [appsDir] [outDir] [--watch] [--standalone]
nanoapps run [appsDir] [--port 3000]
```

## Code Conventions

- Use Node-compatible APIs in library code (`node:fs/promises`, `node:path`, etc.) for runtime portability
- Bun APIs (`Bun.file`, `Bun.build`, `Bun.spawn`, etc.) are fine in `src/server.ts`, `src/cli.ts`, and tests
- TypeScript strict mode — no `any` unless unavoidable
- Each app's `tool.ts` default-exports a `defineApp()` call
- Multi-tool apps use `tools: [{ name, description, inputSchema, handler }]` — each tool name is auto-prefixed with the app name (e.g. `"kanban"` + `"add_task"` → `"kanban_add_task"`)
- Shared types (e.g. `RegisterFn`, `McpHandlerOptions`, `ToolContext`, `AuthInfo`, `SessionStore`, `SessionData`) are exported from `src/index.ts`
- Resource URIs follow the pattern `ui://<app-name>/app.html`
- Client-side code uses `@modelcontextprotocol/ext-apps` `App` class for host communication
- Framework adapters go in their own file (e.g. `src/hono.ts`) and are exposed as package subpath exports

## Adding a New App

See [docs/adding-apps.md](docs/adding-apps.md) for steps, app types (single-tool, multi-tool, tool-only), and examples.

## Testing

See [docs/testing.md](docs/testing.md) for test structure, writing tests, and running them.

See [docs/curl-testing.md](docs/curl-testing.md) for manual testing with curl.

## Theming

See [docs/theming.md](docs/theming.md) for adding light/dark theme support to app UIs.

## When Making Changes

- After modifying any app UI or tool, run `bun run build:apps` to rebuild (or use `bun run dev` which watches automatically)
- Must build before running — app UIs will 404 without a prior build
- HTML files are cached in memory after first read — restart the server after rebuilding in production
- Keep apps small and focused — each app should do one thing well
- Don't add shared utilities unless three or more apps need the same thing

## Gotchas

- **Runtime portability**: All library exports (`src/index.ts`, `src/hono.ts`, `src/build.ts`) must stay runtime-agnostic — no `Bun.*` APIs. Use `node:fs/promises`, `node:path`, etc. Bun-specific APIs are fine in `src/server.ts`, `src/cli.ts`, and tests.
- **NANOAPPS_DIR env var**: The loader defaults to `src/apps/` but respects `NANOAPPS_DIR` for loading pre-built apps from a custom directory (e.g. `NANOAPPS_DIR=./dist bun run start`)
- **collectApps options**: Accepts `string` (appsDir) for backward compat or `{ appsDir?, distDir? }`. When loading source tools (tool.ts) with no co-located app.html, `distDir` is checked for built HTML (e.g. `collectApps({ distDir: "./dist" })`)
- **defineApp HTML fallback**: When no `htmlDir` is passed, `defineApp` looks for `app.html` co-located with the tool file (`import.meta.dir`). This works for built tool.js files where app.html is in the same directory.
- **Loader file priority**: The loader tries `tool.js` first, then `tool.ts`, allowing both pre-built dist and source-tree loading
- **inputSchema must be Zod**: `defineApp({ inputSchema })` is typed as `ZodRawShape` — pass a Zod raw shape (e.g. `{ action: z.enum(["a","b"]) }`), not a JSON Schema object. The MCP SDK calls `.safeParseAsync()` on it. Omitting `inputSchema` (default `{}`) is fine for tools with no params. Import `z` from `"zod"`.
- **idleTimeout: 0**: Set in server.ts to prevent Bun from killing long-lived MCP SSE streams
- **Session store**: Session management is pluggable via `sessionStore` on `McpHandlerOptions`. The default `MemorySessionStore` uses TTL-based eviction (configurable via `sessionTtlMs`). When `sessionStore` is provided, `sessionTtlMs` is ignored. Custom stores must call `transport.close()` when deleting a session. `store.get()` should reset any idle timeout (the default store does this automatically).
- **MCP transport**: Use `WebStandardStreamableHTTPServerTransport` (not `StreamableHTTPServerTransport`) — the latter needs Node.js req/res which Bun/Hono don't provide
- **Accept header**: MCP requests require `Accept: application/json, text/event-stream` or the transport rejects them
- **Body stream consumption**: In `mcp.ts`, body is parsed once and passed via `parsedBody` option to avoid double-reading the request stream
- **registerAppTool requires `_meta.ui`**: `registerAppTool` from `@modelcontextprotocol/ext-apps/server` crashes if `_meta.ui` is omitted. Tool-only apps (no UI) must use `server.tool()` from the MCP SDK directly instead.
- **Tool-only htmlDir signal**: The loader passes `htmlDir=false` (not `undefined`) when no `app.html` exists. `undefined` still means "use co-located fallback".
- **`--standalone` build**: Default build uses `--packages=external` (npm imports stay as bare specifiers, resolved from `node_modules` at runtime). `--standalone` omits this flag so Bun bundles all deps into each `tool.js` — larger files but no runtime deps needed.
- **Shared display strings**: ASCII banner and color helper live in `src/banner.ts`. Don't duplicate inline — import `printBanner()`.
- **Handler signature**: `ToolHandler` is `(args, context) => Promise<string | ToolContent[]>`. The `context: ToolContext` parameter is always provided by `wrapHandler` (defaults to `{}` if the MCP SDK omits it). Handlers that don't need auth can ignore the second argument.
- **resolveAuth runs per-request**: `resolveAuth` in `McpHandlerOptions` is called once per HTTP request (both stateless and stateful session requests). It receives the raw `Request` — only read headers, do not consume the body (it's already parsed by `mcp.ts`).
- **AuthInfo type**: Re-exported from `@modelcontextprotocol/sdk/server/auth/types.js`. Use the `extra: Record<string, unknown>` field on `AuthInfo` for custom user data (email, role, etc.).
