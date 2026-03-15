---
description: Convert an existing app into a nanoapp served via MCP. Use when the user has existing code (a web app, CLI tool, API, script, or UI) and wants to wrap it as a nanoapp.
allowed-tools: Read, Write, Edit, Glob, Grep, Bash, Agent
argument-hint: [path or description of the existing app]
---

# Convert an Existing App to a Nanoapp

Convert existing code into a nanoapp: **$ARGUMENTS**

## Step 1: Analyze the Existing App

Read and understand the existing code. Identify:

1. **Core functionality** — What does the app do? What are its main operations?
2. **Inputs and outputs** — What data does it accept? What does it return?
3. **State** — Does it have server-side state (in-memory, database, files)?
4. **UI** — Does it have a frontend? What framework (React, Vue, vanilla, etc.)?
5. **Dependencies** — What packages does it use? Are they compatible with the nanoapp runtime?

## Step 2: Design the MCP Tool Mapping

Map the existing app's functionality to MCP tools:

| Existing pattern | Nanoapp equivalent |
|---|---|
| Single function / single endpoint | **Single-tool** app |
| Multiple endpoints / CRUD operations | **Multi-tool** app with tools array |
| Backend-only / CLI tool / no UI | **Tool-only** app (no `ui/` directory) |
| Full-stack app with frontend | **Single or multi-tool with UI** |

For each tool, define:
- **name**: short, descriptive, snake_case (e.g., `search`, `add_item`, `generate`)
- **description**: clear sentence explaining what it does (shown to LLMs)
- **inputSchema**: Zod raw shape mapping the tool's parameters
- **handler**: async function wrapping the existing logic

## Step 3: Detect Project Context

Check whether the user is working inside the nanoapps repo or an external project:

- If `src/define-app.ts` exists → in-repo, use relative imports: `import { defineApp } from "../../define-app.ts";`
- Otherwise → external project, use: `import { defineApp } from "nanoapps";`

Check package.json for required dependencies:
- `nanoapps` and `zod` — required for all apps
- `@modelcontextprotocol/ext-apps` — required only if the app has a UI

## Step 4: Create the Nanoapp Files

### 4a. Create tool.ts

Wrap the existing logic in `defineApp()`. Key patterns:

**Wrapping a single function:**
```ts
import { z } from "zod";
import { defineApp } from "nanoapps"; // or relative import
// Import existing logic
import { existingFunction } from "../path/to/existing";

export default defineApp({
  name: "<app-name>",
  title: "<Human-Readable Title>",
  description: "<What this tool does>",
  inputSchema: {
    // Map existing function params to Zod types
    query: z.string().describe("Search query"),
    limit: z.number().optional().describe("Max results"),
  },
  handler: async (args) => {
    const result = await existingFunction(args.query as string, args.limit as number);
    return JSON.stringify(result);
  },
});
```

**Wrapping multiple endpoints / operations:**
```ts
import { z } from "zod";
import { defineApp } from "nanoapps";
import { listItems, addItem, deleteItem } from "../path/to/existing";

export default defineApp({
  name: "<app-name>",
  title: "<Human-Readable Title>",
  tools: [
    {
      name: "list",
      description: "List all items",
      handler: async () => JSON.stringify(await listItems()),
    },
    {
      name: "add",
      description: "Add a new item",
      inputSchema: {
        title: z.string().describe("Item title"),
      },
      handler: async (args) => {
        const item = await addItem(args.title as string);
        return JSON.stringify(item);
      },
    },
    {
      name: "delete",
      description: "Delete an item",
      inputSchema: {
        id: z.string().describe("Item ID"),
      },
      handler: async (args) => {
        await deleteItem(args.id as string);
        return JSON.stringify({ deleted: args.id });
      },
    },
  ],
});
```

**Inlining simple logic (no external import needed):**
```ts
import { defineApp } from "nanoapps";

export default defineApp({
  name: "<app-name>",
  title: "<Title>",
  description: "<Description>",
  handler: async () => {
    // Inline the logic directly if it's simple enough
    return crypto.randomUUID();
  },
});
```

### 4b. Convert the UI (if applicable)

If the existing app has a frontend, convert it to the nanoapp UI pattern.

**Key changes needed:**

1. **Replace API calls with `app.callServerTool()`** — instead of `fetch("/api/items")`, use:
   ```ts
   const result = await app.callServerTool({
     name: "<app-name>_<action>", // or just "<app-name>" for single-tool
     arguments: { ... },
   });
   ```

2. **Parse MCP tool results** — server responses come wrapped in MCP content format:
   ```ts
   function parseResult(result: { content?: { type: string; text?: string }[] }) {
     const text = result.content?.find((c) => c.type === "text")?.text;
     if (!text) return null;
     try { return JSON.parse(text); } catch { return text; }
   }
   ```

3. **Add host theme support** — wire up the MCP Apps theme system:
   ```ts
   import {
     App,
     applyDocumentTheme,
     applyHostFonts,
     applyHostStyleVariables,
   } from "@modelcontextprotocol/ext-apps";

   const app = new App({ name: "<Title>", version: "0.1.0" });

   function applyHostContext(ctx: ReturnType<typeof app.getHostContext>) {
     if (!ctx) return;
     if (ctx.theme) applyDocumentTheme(ctx.theme);
     if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
     if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
   }

   app.onhostcontextchanged = applyHostContext;
   // ... register other handlers ...
   app.connect().then(() => applyHostContext(app.getHostContext()));
   ```

4. **Handle external tool results** — register `app.ontoolresult` so the UI updates when tools are called externally (e.g., by an LLM):
   ```ts
   app.ontoolresult = (result) => {
     const data = parseResult(result);
     if (data) updateUI(data);
   };
   ```

5. **Convert CSS to use theme tokens** — replace hardcoded colors with CSS custom properties, and add `[data-theme="light"]` overrides:
   ```css
   :root {
     --bg: #06060c;
     --text: #e8e4d9;
     /* dark defaults */
   }
   [data-theme="light"] {
     --bg: #f5f3ee;
     --text: #1a1816;
   }
   body { background: var(--bg); color: var(--text); }
   ```

6. **Strip framework if needed** — nanoapp UIs are single HTML files bundled by Bun. If the existing app uses React/Vue/Svelte, either:
   - Keep the framework (Bun can bundle it) and adapt the entry point
   - Convert to vanilla TS if the UI is simple enough

7. **Create the UI files:**
   - `ui/index.html` — HTML shell, loads `./styles.css` and `./app.ts`
   - `ui/app.ts` — client-side logic with MCP Apps integration
   - `ui/styles.css` — styles with dark/light theme tokens

### 4c. Handle Dependencies

- **Server-side deps**: Can be imported in `tool.ts` normally. They'll be resolved from `node_modules` at runtime (or bundled with `--standalone`).
- **Client-side deps**: Bun's HTML bundler handles them — just import in `app.ts`.
- **Zod is required**: `inputSchema` must use Zod types, not JSON Schema.

## Step 5: Build and Verify

```bash
bun run build:apps
```

Verify output in `dist/<app-name>/`:
- `tool.js` (always present)
- `app.html` (only if `ui/` exists)

Test the tool with curl (if a server is configured):
```bash
# Start server
bun run dev

# List tools (should include the new app)
curl -s http://localhost:3000/mcp -X POST \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | jq

# Call the tool
curl -s http://localhost:3000/mcp -X POST \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"<tool-name>","arguments":{}}}' | jq
```

## Common Conversion Patterns

### REST API → Multi-tool
Each endpoint becomes a tool. GET → read/list tool, POST → create tool, PUT → update tool, DELETE → delete tool.

### CLI tool → Tool-only
CLI arguments become `inputSchema` params. stdout becomes the handler return value.

### Script → Tool-only
Function params become `inputSchema`. Return value becomes handler return.

### Full-stack app → Multi-tool with UI
Backend routes become tools. Frontend adapts to use `app.callServerTool()` instead of fetch.

## Key Rules

- **inputSchema must be Zod**: `{ key: z.type() }`, not JSON Schema. Import `z` from `"zod"`.
- **Handler returns**: `string` (becomes text content) or `ToolContent[]`.
- **Tool names**: Multi-tool names auto-prefix with app name + underscore.
- **No manual registration**: Loader auto-discovers apps from the apps directory.
- **UI connection order**: Register `onhostcontextchanged` → call `connect()` → apply initial context.
- **External results**: Always register `app.ontoolresult` so the UI responds to LLM-triggered tool calls.
