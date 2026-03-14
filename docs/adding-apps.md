# Adding Apps

## Dependencies

`defineApp()` and `inputSchema` require `nanoapps` and `zod`:

```bash
bun add nanoapps zod
```

Apps with a UI also need the MCP Apps client SDK for host communication (theme, messaging, etc.):

```bash
bun add @modelcontextprotocol/ext-apps
```

## Steps

1. Create `src/apps/<name>/tool.ts` using `defineApp()`
2. Optionally create `src/apps/<name>/ui/` with `index.html`, `app.ts`, and `styles.css` (skip for tool-only apps)
3. Run `bun run build:apps` to produce `dist/<name>/tool.js` (+ `app.html` if UI exists)
4. The loader picks it up automatically on next server start

## App Types

### Single tool with UI

The simplest app — one tool backed by one UI. See `src/apps/hello/` for a working example.

```ts
import { defineApp } from "../../define-app.ts";

export default defineApp({
  name: "hello",
  title: "Hello",
  description: "A simple hello world nanoapps demo.",
  handler: async () => {
    const time = new Date().toISOString();
    return `Hello from nanoapps! Server time: ${time}`;
  },
});
```

Handlers receive a second `context` argument with auth and session info (see [Authentication](#authentication) below):

```ts
handler: async (args, context) => {
  const userId = context.authInfo?.clientId;
  return userId ? `Hello, user ${userId}!` : "Hello, anonymous!";
},
```

### Multi-tool with UI

Multiple tools sharing one UI resource. Pass a `tools` array instead of `description`/`handler`. Each tool name is auto-prefixed with the app name (e.g. `"kanban"` + `"add_task"` → `"kanban_add_task"`). See `src/apps/kanban/` for a working example.

### Tool-only (no UI)

Just omit the `ui/` directory. The loader detects no `app.html` and passes `htmlDir=false` to `defineApp`, which skips resource registration and uses `server.tool()` instead of `registerAppTool`. See `src/apps/guid/` for a working example.

```ts
import { defineApp } from "../../define-app.ts";

export default defineApp({
  name: "guid",
  title: "GUID Generator",
  description: "Generate a random GUID/UUID v4.",
  handler: async () => crypto.randomUUID(),
});
```

## Authentication

Tool handlers receive a `context` object as their second argument. When the server is configured with a `resolveAuth` callback, `context.authInfo` contains the resolved identity.

```ts
import { defineApp } from "../../define-app.ts";

export default defineApp({
  name: "my-notes",
  title: "My Notes",
  description: "List notes for the current user.",
  handler: async (args, context) => {
    const userId = context.authInfo?.clientId;
    if (!userId) return "Not authenticated";
    const notes = await db.notes.findByUser(userId);
    return JSON.stringify(notes);
  },
});
```

The `context` object:

| Field | Type | Description |
|-------|------|-------------|
| `authInfo` | `AuthInfo \| undefined` | Auth info from `resolveAuth` — includes `token`, `clientId`, `scopes`, and optional `extra` data |
| `sessionId` | `string \| undefined` | MCP session ID (stateful connections only) |

See the [README](../README.md#authentication) for how to configure `resolveAuth` on the server.

## Session Handling

Stateful MCP sessions are managed by a pluggable `SessionStore`. The default in-memory store handles TTL-based eviction automatically. To use a custom store (e.g. Redis, LRU, max-session limits), see the [README](../README.md#session-handling).
