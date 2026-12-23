import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, ChildProcess } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const PORT = 3987;
const SECRET = "test-secret-0123456789abcdefghijklmnop";
let proc: ChildProcess;

before(async () => {
  proc = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
    env: { ...process.env, PORT: String(PORT), CONNECTOR_SECRET: SECRET, DEMO_MODE: "true" },
    stdio: "pipe",
  });
  await new Promise<void>((resolve, reject) => {
    proc.stdout!.on("data", (d) => String(d).includes("listening") && resolve());
    proc.on("exit", (c) => reject(new Error(`server exited ${c}`)));
  });
});
after(() => proc.kill());

test("rejects a wrong secret", async () => {
  const res = await fetch(`http://localhost:${PORT}/mcp/wrong`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  assert.equal(res.status, 401);
});

test("works end to end over HTTP with the secret URL", async () => {
  const client = new Client({ name: "http-test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://localhost:${PORT}/mcp/${SECRET}`)));
  const { tools } = await client.listTools();
  assert.equal(tools.length, 2);
  const add = await client.callTool({ name: "add_contact", arguments: { name: "Alan Turing", email: "alan@example.com" } });
  assert.notEqual(add.isError, true);
  const found: any = await client.callTool({ name: "search_contacts", arguments: { query: "turing" } });
  assert.match(found.content[0].text, /alan@example.com/);
  await client.close();
});
