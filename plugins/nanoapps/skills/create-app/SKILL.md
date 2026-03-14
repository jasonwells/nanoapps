---
description: Create a new nanoapp from scratch. Use when the user wants to build a new MCP app/tool, create a nanoapp, or add a new app to their nanoapps project.
allowed-tools: Read, Write, Edit, Glob, Grep, Bash, Agent
argument-hint: [description of the app to build]
---

# Create a New Nanoapp

Build a new nanoapp based on the user's description: **$ARGUMENTS**

## Step 1: Detect Project Context

Determine the import style by checking if `src/define-app.ts` exists in the project root:

- **In the nanoapps repo itself** → use relative imports: `import { defineApp } from "../../define-app.ts";`
- **External project using nanoapps as a dependency** → use: `import { defineApp } from "nanoapps";`

Also check if `zod` and `@modelcontextprotocol/ext-apps` are available (check package.json). If missing, tell the user what to install:
- All apps need: `nanoapps` and `zod`
- Apps with UI also need: `@modelcontextprotocol/ext-apps`

Determine the apps directory:
- In the nanoapps repo: `src/apps/`
- External project: check for an existing apps directory, or ask the user

## Step 2: Determine App Type

Based on the user's description, decide which type to build:

| Type | When to use | Files |
|------|-------------|-------|
| **Single-tool with UI** | One action + visual interface | `tool.ts` + `ui/` |
| **Multi-tool with UI** | Multiple related actions + shared UI | `tool.ts` + `ui/` |
| **Tool-only (no UI)** | Server-side utility, no visual needed | `tool.ts` only |

If the description is ambiguous, ask the user which type they want.

## Step 3: Create Files

### App directory

Create `<apps-dir>/<app-name>/` where `<app-name>` is a short kebab-case name.

### tool.ts — Single-tool with UI

```ts
import { z } from "zod";
import { defineApp } from "../../define-app.ts"; // or "nanoapps"

export default defineApp({
  name: "<app-name>",
  title: "<Human-Readable Title>",
  description: "<What the tool does — this is shown to LLMs>",
  inputSchema: {
    // Zod raw shape — each key is a z.type()
    // Example: query: z.string().describe("Search query"),
    // Omit inputSchema entirely if the tool takes no parameters
  },
  handler: async (args, context) => {
    // args: Record<string, unknown> — validated against inputSchema
    // context: { authInfo?: AuthInfo, sessionId?: string }
    // Return a string (becomes text content) or ToolContent[]
    return "result";
  },
});
```

### tool.ts — Multi-tool with UI

```ts
import { z } from "zod";
import { defineApp } from "../../define-app.ts"; // or "nanoapps"

export default defineApp({
  name: "<app-name>",
  title: "<Human-Readable Title>",
  tools: [
    {
      name: "<action_name>", // auto-prefixed: "<app-name>_<action_name>"
      description: "<What this tool does>",
      inputSchema: {
        // Zod raw shape
      },
      handler: async (args, context) => {
        return "result";
      },
    },
    // ... more tools
  ],
});
```

### tool.ts — Tool-only (no UI)

Same as single-tool, just don't create a `ui/` directory. The loader auto-detects.

```ts
import { defineApp } from "../../define-app.ts"; // or "nanoapps"

export default defineApp({
  name: "<app-name>",
  title: "<Human-Readable Title>",
  description: "<What the tool does>",
  handler: async () => {
    return "result";
  },
});
```

### ui/index.html (if app has UI)

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title><App Title></title>
  <link rel="stylesheet" href="./styles.css" />
</head>
<body>
  <main id="app">
    <!-- App UI here -->
  </main>
  <script src="./app.ts" type="module"></script>
</body>
</html>
```

### ui/app.ts (if app has UI)

```ts
import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";

const app = new App({ name: "<App Title>", version: "0.1.0" });

/* ===== Host theme ===== */
function applyHostContext(ctx: ReturnType<typeof app.getHostContext>) {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
}

app.onhostcontextchanged = applyHostContext;

/* ===== DOM refs ===== */
// Get references to DOM elements here

/* ===== Parse server response ===== */
function parseResult(result: { content?: { type: string; text?: string }[] }) {
  const text = result.content?.find((c) => c.type === "text")?.text;
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/* ===== Handle external tool results (from LLM) ===== */
app.ontoolresult = (result) => {
  const data = parseResult(result);
  if (data) {
    // Update UI with result
  }
};

/* ===== Event listeners ===== */
// Wire up button clicks, form submissions, etc.
// Call server tools with:
//   await app.callServerTool({ name: "<tool-name>", arguments: { ... } })
// For multi-tool apps, use the full prefixed name: "<app-name>_<action>"

/* ===== Init ===== */
app.connect().then(() => {
  applyHostContext(app.getHostContext());
  // Load initial state if needed
});
```

### ui/styles.css (if app has UI)

Include both dark (default) and light theme tokens:

```css
/* ===== tokens ===== */
:root {
  --bg: #06060c;
  --surface: #0e0e18;
  --border: #1a1a2e;
  --text: #e8e4d9;
  --text-dim: #6b6878;
  --accent: #e2a84b;
  --accent-glow: rgba(226, 168, 75, 0.12);
}

/* ===== light theme ===== */
[data-theme="light"] {
  --bg: #f5f3ee;
  --surface: #ffffff;
  --border: #d8d4cb;
  --text: #1a1816;
  --text-dim: #7a756b;
  --accent: #b07d2e;
  --accent-glow: rgba(176, 125, 46, 0.1);
}

/* ===== reset ===== */
*, *::before, *::after {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

/* ===== body ===== */
body {
  background: var(--bg);
  color: var(--text);
  font-family: system-ui, -apple-system, sans-serif;
  min-height: 100vh;
}

/* ===== app styles ===== */
/* Add app-specific styles here using var(--token) for colors */
```

## Step 4: Design the UI

If the app has a UI, design it thoughtfully. Use the `/frontend-design` skill if the user wants a polished, distinctive interface. Otherwise, keep it clean and functional.

Key UI patterns:
- Use CSS custom properties (`var(--bg)`, `var(--text)`, etc.) for all colors so theming works
- Override hardcoded `rgba()` values in `[data-theme="light"]` selectors
- Register `app.onhostcontextchanged` BEFORE calling `app.connect()`
- Apply initial host context AFTER `connect()` resolves
- Use `app.callServerTool({ name, arguments })` to call server tools from the UI
- Register `app.ontoolresult` to handle results triggered by external callers (e.g., the LLM)
- For multi-tool apps, tool names in callServerTool use the full prefixed form: `"<app-name>_<action>"`

## Step 5: Build and Verify

After creating files, build the app:

```bash
bun run build:apps
```

Check that the output exists in `dist/<app-name>/`:
- `tool.js` (always)
- `app.html` (only if UI exists)

If the project has tests, run them: `bun test`

## Key Rules

- **inputSchema must be Zod**: Pass a Zod raw shape `{ key: z.type() }`, never a JSON Schema object. Import `z` from `"zod"`.
- **Handler returns**: Return `string` (becomes text content) or `ToolContent[]` for rich responses.
- **Handler context**: Second arg is always `{ authInfo?, sessionId? }`. Ignore it if you don't need auth.
- **Tool names**: For multi-tool apps, each tool's `name` is auto-prefixed with the app name and underscore.
- **No manual registration**: The loader auto-discovers apps — just create the files in the right place.
- **Resource URIs**: Automatically set to `ui://<app-name>/app.html` — don't configure manually.
