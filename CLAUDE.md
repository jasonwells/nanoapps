# Nanoapps

MCP Apps server built with Bun and Hono. Each "nanoapp" is a self-contained MCP app with server-side tool logic and a single-file HTML UI.

See @Agents.md for architecture, conventions, commands, and contribution guidelines.

See @docs/curl-testing.md for manual testing with curl.

## Gotchas

- **Must build before running**: `bun run build:apps` must run before `bun run start` or app UIs will 404
- **idleTimeout: 0**: Set in server.ts to prevent Bun from killing long-lived MCP SSE streams
- **Session TTL**: Stateful sessions expire after 30 minutes of inactivity (configurable via `sessionTtlMs` in `createMcpHandler`)
- **HTML caching**: Built HTML files are cached in memory on first read — restart the server after rebuilding apps in production
- **Single endpoint**: `/mcp` handles both stateful and stateless — send `initialize` to start a session, or just call tools directly for stateless
