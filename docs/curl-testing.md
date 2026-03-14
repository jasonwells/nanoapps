# curl Testing

All examples assume the server is running on `http://localhost:3000`.

## Stateless

No initialize or session required. Each request is independent.

### List tools

```bash
curl -s http://localhost:3000/mcp -X POST \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | jq
```

### List resources

```bash
curl -s http://localhost:3000/mcp -X POST \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"resources/list"}' | jq
```

### Call a tool

```bash
curl -s http://localhost:3000/mcp -X POST \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"hello","arguments":{}}}' | jq
```

### Read a resource

```bash
curl -s http://localhost:3000/mcp -X POST \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"resources/read","params":{"uri":"ui://hello/app.html"}}' | jq
```

## Stateful

Send `initialize` first to get a session ID, then pass it on subsequent requests.

### Initialize

```bash
curl -si http://localhost:3000/mcp -X POST \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl","version":"1.0.0"}}}'
```

Copy the `mcp-session-id` header from the response.

### Subsequent requests (with session)

```bash
curl -s http://localhost:3000/mcp -X POST \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "mcp-session-id: <SESSION_ID>" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' | jq
```

```bash
curl -s http://localhost:3000/mcp -X POST \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "mcp-session-id: <SESSION_ID>" \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"hello","arguments":{}}}' | jq
```

## Health check

```bash
curl -s http://localhost:3000/health | jq
```
