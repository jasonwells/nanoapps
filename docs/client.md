# Client Helper (`nanoapps/ui`)

`Nanoapp` is the browser-side helper for nanoapp UIs. It auto-detects the host (ChatGPT's `window.openai` or Anthropic MCP Apps via `@modelcontextprotocol/ext-apps`), auto-connects, auto-applies the host theme, and exposes a single API that works in both environments — so your widget code doesn't branch on `if (window.openai)`.

## Quick start

```ts
import { Nanoapp } from "nanoapps/ui";

const app = new Nanoapp({ name: "Hello", version: "0.1.0" });

// Optional — `ready` resolves once the host is connected and initial context applied.
await app.ready;

// Call a tool. Same call works in ChatGPT and Anthropic.
const result = await app.callTool("hello", { name: "world" });
console.log(result.data);        // payload — structuredContent (OpenAI) or parsed text (Anthropic)
console.log(result.text);        // first text content block
console.log(result.json);        // text parsed as JSON (cached)
console.log(result.structured);  // OpenAI structuredContent, when provided
console.log(result.meta);        // OpenAI _meta, when provided
console.log(result.isError);

// React to externally-triggered tool results (i.e. the model called the tool, not the widget).
app.onToolResult((r) => render(r));

// React to host context changes (theme, displayMode, locale).
app.onContextChange((ctx) => console.log(ctx.theme, ctx.displayMode));
```

## API

| Member | Purpose |
|---|---|
| `app.ready` | Promise that resolves once the host is connected. Safe to skip if you don't need to wait. |
| `app.context` | Snapshot of host context: `{ theme, displayMode, locale, userAgent, maxHeight?, safeArea? }`. |
| `app.state` | Current widget state (the value last passed to `setState`). |
| `app.onContextChange(fn)` | Subscribe to context updates. Returns an unsubscribe function. |
| `app.onToolResult(fn)` | Subscribe to externally-triggered tool results. Returns an unsubscribe function. |
| `app.callTool(name, args?)` | Call a server tool. Returns a `ToolResult`. |
| `app.setState(value)` | Persist widget state. ChatGPT native; in-memory only on Anthropic. |
| `app.sendFollowUp(prompt)` | Post a follow-up turn as the user. Returns `true` if the host accepted it. |
| `app.requestDisplayMode(mode)` | Request `"inline" \| "fullscreen" \| "pip"`. Returns the mode actually granted. |

## ToolResult

A unified wrapper around tool responses from either host:

| Field | Description |
|---|---|
| `data` | Payload regardless of host: `structured` if present, otherwise `json`. Use this when you just want the data. |
| `text` | First text content block as string (or `undefined`). |
| `json` | `text` parsed as JSON, cached. `undefined` if not JSON. |
| `structured` | OpenAI `structuredContent` if the server set it. |
| `meta` | OpenAI `_meta` if the server set it. |
| `content` | Full content array (model-visible blocks). |
| `isError` | True if the tool reported an error. |

## Server side

`defineApp` already emits the OpenAI Apps SDK metadata aliases. To make a UI actually appear in ChatGPT, set the resource MIME type:

```ts
defineApp({
  name: "hello",
  title: "Hello",
  description: "...",
  handler: async () => "hi",
  mimeType: "text/html+skybridge", // required by ChatGPT
});
```

See [adding-apps.md](./adding-apps.md#openai-apps-sdk-chatgpt-compatibility) for the full list of optional OpenAI fields.
