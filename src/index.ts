import { timingSafeEqual } from "node:crypto";
import express, { Request, Response, NextFunction } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createServer } from "./server.js";
import { ContactStore, MemoryStore } from "./store.js";
import { GoogleSheetStore } from "./googleSheet.js";

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}

function buildStore(): ContactStore {
  if (process.env.DEMO_MODE === "true") {
    console.warn("DEMO_MODE: using an in-memory sheet, nothing is saved.");
    return new MemoryStore([
      { name: "Ada Lovelace", email: "ada@example.com", phone: "", company: "Analytical Engines", notes: "Demo row" },
    ]);
  }
  const raw = required("GOOGLE_SERVICE_ACCOUNT_JSON");
  return new GoogleSheetStore({
    spreadsheetId: required("SPREADSHEET_ID"),
    tab: process.env.SHEET_TAB ?? "Contacts",
    // Accept raw JSON or base64, since some hosts mangle multi-line env values.
    serviceAccountJson: raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"),
  });
}

const secret = required("CONNECTOR_SECRET");
if (secret.length < 32) throw new Error("CONNECTOR_SECRET must be at least 32 characters");
const store = buildStore();

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/**
 * claude.ai custom connectors take a URL, so the secret travels in the path:
 * https://your-host/mcp/<CONNECTOR_SECRET>. Other clients may send it as a
 * Bearer token to /mcp instead.
 */
function checkSecret(req: Request, res: Response, next: NextFunction) {
  const fromPath = typeof req.params.secret === "string" ? req.params.secret : "";
  const header = req.header("authorization") ?? "";
  const fromHeader = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (safeEqual(fromPath || fromHeader, secret)) return next();
  res.status(401).json({ error: "unauthorized" });
}

// Small fixed-window rate limit per client IP.
const hits = new Map<string, { count: number; reset: number }>();
function rateLimit(req: Request, res: Response, next: NextFunction) {
  const key = req.ip ?? "unknown";
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.reset < now) {
    hits.set(key, { count: 1, reset: now + 60_000 });
    return next();
  }
  if (++entry.count > 60) return res.status(429).json({ error: "too many requests" });
  next();
}

async function handle(req: Request, res: Response) {
  // Stateless: a fresh server and transport per request, nothing kept between calls.
  const server = createServer(store);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => {
    transport.close();
    server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("MCP request failed:", err instanceof Error ? err.message : err);
    if (!res.headersSent) res.status(500).json({ error: "internal error" });
  }
}

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "100kb" }));
app.get("/health", (_req, res) => {
  res.json({ ok: true });
});
for (const path of ["/mcp", "/mcp/:secret"]) {
  app.post(path, rateLimit, checkSecret, handle);
  // Stateless server: no standalone SSE stream and no sessions to delete.
  app.get(path, (_req, res) => {
    res.status(405).set("Allow", "POST").end();
  });
  app.delete(path, (_req, res) => {
    res.status(405).set("Allow", "POST").end();
  });
}

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`sheets-crm MCP server listening on :${port}`));
