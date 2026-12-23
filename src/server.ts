import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ContactStore } from "./store.js";

/**
 * Builds the MCP server. It exposes exactly two tools. There is deliberately no
 * update, delete or bulk tool, so Claude has no way to change or remove rows.
 */
export function createServer(store: ContactStore): McpServer {
  const server = new McpServer({ name: "sheets-crm", version: "1.0.0" });

  server.registerTool(
    "search_contacts",
    {
      title: "Search contacts",
      description:
        "Search the CRM sheet. Matches the query against name, email, phone, company and notes (case-insensitive). An empty query lists the first rows.",
      inputSchema: {
        query: z.string().max(200).describe("Text to look for, e.g. a name, company or email domain"),
        limit: z.number().int().min(1).max(50).default(10).describe("Maximum rows to return"),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query, limit }) => {
      const found = await store.search(query, limit);
      const text = found.length
        ? JSON.stringify(found, null, 2)
        : `No contacts match "${query}".`;
      return { content: [{ type: "text", text }] };
    },
  );

  server.registerTool(
    "add_contact",
    {
      title: "Add a contact",
      description:
        "Add one new contact as a new row at the bottom of the CRM sheet. Refuses if a contact with the same email already exists. Never edits or removes existing rows.",
      inputSchema: {
        name: z.string().trim().min(1).max(120),
        email: z.email().max(200),
        phone: z.string().trim().max(40).default(""),
        company: z.string().trim().max(120).default(""),
        notes: z.string().trim().max(1000).default(""),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (contact) => {
      const existing = await store.search(contact.email, 50);
      if (existing.some((c) => c.email.toLowerCase() === contact.email.toLowerCase())) {
        return {
          isError: true,
          content: [{ type: "text", text: `A contact with email ${contact.email} already exists. Nothing was added.` }],
        };
      }
      await store.add(contact);
      return { content: [{ type: "text", text: `Added ${contact.name} <${contact.email}>.` }] };
    },
  );

  return server;
}
