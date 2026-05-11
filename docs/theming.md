# Theming

Apps receive theme information from the host (Claude Desktop, ChatGPT, etc.) at runtime. Theme support is a **client-side concern** — the server just serves HTML.

If you use the `Nanoapp` client helper (see [client.md](./client.md)), theme + host CSS variables + host fonts are applied automatically on connect and on every change. You only need to write the CSS.

```ts
import { Nanoapp } from "nanoapps/ui";
const app = new Nanoapp({ name: "My App", version: "0.1.0" });
// `applyDocumentTheme`, `applyHostStyleVariables`, `applyHostFonts` happen automatically.
```

To opt out of automatic theming, pass `autoApplyTheme: false` and call the helpers yourself (re-exported from `@modelcontextprotocol/ext-apps`).

## CSS

### Add a light theme block in `styles.css`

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

### Fix hardcoded rgba values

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
- Decorative overlays (may need `filter: invert(1)` or opacity reduction)

### Default behavior

When no host context is provided (e.g. local testing without a real MCP host), no `data-theme` attribute is set, and the app renders with the dark `:root` defaults.

## Reference

See `src/apps/hello/ui/` and `src/apps/tictactoe/ui/` for working examples.
