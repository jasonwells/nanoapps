# Testing

Uses Bun's built-in test runner. Test files live alongside source files as `*.test.ts`.

## Running Tests

```bash
bun test                 # Run all tests
bun test src/mcp.test.ts # Run a single file
```

## Test Structure

- `src/define-app.test.ts` — Unit tests for `defineApp()`. Mocks `@modelcontextprotocol/ext-apps/server` via `mock.module()` to capture what gets registered, then asserts tool name, metadata, resource URI, inputSchema, handler wrapping behavior, and co-located HTML fallback.
- `src/loader.test.ts` — Tests that `collectApps()` discovers apps from `src/apps/` and returns valid register functions. Covers the options object form, `distDir` HTML lookup, co-located HTML priority, and backward compatibility with string arg.
- `src/build.test.ts` — Tests for `buildApps()` and `watchApps()`. Verifies tool and UI builds, skipping missing files, initial build in watch mode, and rebuild on file change.
- `src/mcp.test.ts` — Integration tests for `createMcpHandler()`. Creates a Hono app with an inline test fixture (not real apps) and tests stateless requests (tools/list, resources/list, tools/call) and stateful session management (initialize, session reuse).

## Writing Tests

- Place test files next to the module they test: `src/foo.ts` → `src/foo.test.ts`
- Use `bun:test` imports: `import { describe, expect, test } from "bun:test"`
- For infrastructure tests, create inline fixture apps with `defineApp()` rather than depending on real apps
- To mock module dependencies, use `mock.module()` **before** dynamically importing the module under test:
  ```ts
  import { mock } from "bun:test";
  mock.module("some-dep", () => ({ fn: () => "mocked" }));
  const { myFn } = await import("./my-module.ts");
  ```
- For MCP handler tests, create a Hono app with `createMcpHandler()` and use `app.request()` to send requests — no running server needed
- MCP requests need both headers: `Content-Type: application/json` and `Accept: application/json, text/event-stream`

## Manual Testing

See [curl-testing.md](curl-testing.md) for testing with curl against a running server.
