# Theming

Apps receive theme information from the MCP host (e.g. Claude Desktop) at runtime. Theme support is a **client-side concern** — the server just serves HTML and has no role in theming.

## How it works

The `@modelcontextprotocol/ext-apps` package provides:

- `app.getHostContext()` — returns `{ theme, styles, locale, ... }` after connection
- `app.onhostcontextchanged` — fires when the host toggles theme, changes locale, etc.
- `applyDocumentTheme(theme)` — sets `data-theme` attribute and `color-scheme` on `<html>`
- `applyHostStyleVariables(styles)` — sets host CSS variables (`--color-background-primary`, etc.) on `<html>`
- `applyHostFonts(fontCss)` — injects host-provided `@font-face` / `@import` rules

All style helpers are re-exported from the main `"@modelcontextprotocol/ext-apps"` entry point.

## Adding theme support to an app

### 1. Wire up host context in `app.ts`

```ts
import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";

const app = new App({ name: "My App", version: "0.1.0" });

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

Key points:
- Register `onhostcontextchanged` **before** calling `connect()`
- Apply initial context **after** `connect()` resolves
- The helper is safe to call with `null` (returns early)

### 2. Add a light theme block in `styles.css`

The existing `:root` block defines the dark palette (the default). Add a `[data-theme="light"]` selector that overrides the same custom properties:

```css
/* existing dark tokens in :root { ... } */

[data-theme="light"] {
  --bg: #f5f3ee;
  --surface: #ffffff;
  --border: #d8d4cb;
  --text: #1a1816;
  --text-dim: #7a756b;
  /* ... override all app-specific color tokens ... */
}
```

### 3. Fix hardcoded rgba values

Any `rgba(...)` values used directly in selectors (not via `var()`) won't respond to theme changes. Override these in `[data-theme="light"]` selectors:

```css
/* dark (default) */
.cell:not(.occupied):hover {
  background: rgba(200, 192, 176, 0.04);
}

/* light override */
[data-theme="light"] .cell:not(.occupied):hover {
  background: rgba(0, 0, 0, 0.04);
}
```

Common places to check:
- Hover/focus backgrounds
- Box shadows and glows
- Starfield / decorative overlays (may need `filter: invert(1)` or opacity reduction)

### 4. Default behavior

When no host context is provided (e.g. local testing without a real MCP host), `applyDocumentTheme` is never called, no `data-theme` attribute is set, and the app renders with the dark `:root` defaults.

## Reference

See `src/apps/hello/ui/` and `src/apps/tictactoe/ui/` for working examples.
