# Nanoapps

MCP Apps server built with Bun and Hono. Each "nanoapp" is a self-contained MCP app with server-side tool logic and a single-file HTML UI.

See @AGENTS.md for architecture, conventions, commands, gotchas, and contribution guidelines.

See @docs/curl-testing.md for manual testing with curl.

See @docs/adding-apps.md for creating new apps (single-tool, multi-tool, tool-only).

See @docs/theming.md for adding light/dark theme support to app UIs.

See @docs/client.md for the `Nanoapp` browser helper (unified API across ChatGPT and Anthropic MCP Apps hosts).

Auth context: `resolveAuth` on `McpHandlerOptions` → `context.authInfo` in handlers. See README "Authentication" section and @docs/adding-apps.md.

Session handling: Pluggable via `sessionStore` on `McpHandlerOptions`. Default `MemorySessionStore` uses TTL eviction. See README "Session Handling" section.
