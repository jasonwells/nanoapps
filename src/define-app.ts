import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  registerAppTool,
  registerAppResource,
  RESOURCE_MIME_TYPE,
} from "@modelcontextprotocol/ext-apps/server";

type ToolContent = { type: string; text?: string; [key: string]: unknown };

interface AppDefinition {
  /** Unique tool name, also used as the directory name under src/apps/ */
  name: string;
  title: string;
  description: string;
  /** JSON Schema for tool input. Defaults to {} (no params). */
  inputSchema?: Record<string, unknown>;
  /** Return a string (shorthand for text content) or a full content array. */
  handler: (args: Record<string, unknown>) => Promise<string | ToolContent[]>;
}

export type RegisterFn = (server: McpServer) => void;

interface NanoApp {
  name: string;
  register: RegisterFn;
}

export function defineApp(definition: AppDefinition): NanoApp {
  const { name, title, description, inputSchema = {}, handler } = definition;
  const resourceUri = `ui://${name}/app.html`;

  return {
    name,
    register(server: McpServer) {
      registerAppTool(
        server,
        name,
        {
          title,
          description,
          inputSchema,
          _meta: { ui: { resourceUri } },
        },
        async (args: Record<string, unknown>) => {
          const result = await handler(args);
          const content =
            typeof result === "string"
              ? [{ type: "text" as const, text: result }]
              : result;
          return { content };
        }
      );

      let cachedHtml: string | undefined;
      registerAppResource(
        server,
        resourceUri,
        resourceUri,
        { mimeType: RESOURCE_MIME_TYPE },
        async () => {
          cachedHtml ??= await readFile(
            join(import.meta.dir, "..", "dist", name, "app.html"),
            "utf-8"
          );
          return {
            contents: [
              { uri: resourceUri, mimeType: RESOURCE_MIME_TYPE, text: cachedHtml },
            ],
          };
        }
      );
    },
  };
}
