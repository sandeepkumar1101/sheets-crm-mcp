import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../src/server.js";
import { MemoryStore } from "../src/store.js";

async function connect(store: MemoryStore) {
  const server = createServer(store);
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1.0.0" });
  await Promise.all([server.connect(serverT), client.connect(clientT)]);
  return client;
}

const seed = () =>
  new MemoryStore([
    { name: "Ada Lovelace", email: "ada@example.com", phone: "", company: "Analytical Engines", notes: "" },
    { name: "Grace Hopper", email: "grace@navy.example", phone: "555-0100", company: "US Navy", notes: "COBOL" },
  ]);

const text = (r: any) => r.content[0].text as string;

test("exposes exactly two tools and nothing that deletes", async () => {
  const client = await connect(seed());
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ["add_contact", "search_contacts"]);
  assert.equal(tools.find((t) => t.name === "search_contacts")?.annotations?.readOnlyHint, true);
  assert.equal(tools.find((t) => t.name === "add_contact")?.annotations?.destructiveHint, false);
});

test("search matches any field, case-insensitive", async () => {
  const client = await connect(seed());
  const r = await client.callTool({ name: "search_contacts", arguments: { query: "cobol" } });
  assert.match(text(r), /Grace Hopper/);
  assert.doesNotMatch(text(r), /Ada/);
});

test("search respects the limit", async () => {
  const client = await connect(seed());
  const r = await client.callTool({ name: "search_contacts", arguments: { query: "", limit: 1 } });
  assert.equal(JSON.parse(text(r)).length, 1);
});

test("add appends one row", async () => {
  const store = seed();
  const client = await connect(store);
  const r = await client.callTool({
    name: "add_contact",
    arguments: { name: "Alan Turing", email: "alan@example.com", company: "Bletchley" },
  });
  assert.equal(r.isError, undefined);
  assert.equal(store.all().length, 3);
  assert.equal(store.all()[2].email, "alan@example.com");
});

test("add refuses a duplicate email and changes nothing", async () => {
  const store = seed();
  const client = await connect(store);
  const r = await client.callTool({ name: "add_contact", arguments: { name: "Ada again", email: "ADA@example.com" } });
  assert.equal(r.isError, true);
  assert.equal(store.all().length, 2);
});

test("add rejects an invalid email", async () => {
  const store = seed();
  const client = await connect(store);
  const r = await client.callTool({ name: "add_contact", arguments: { name: "X", email: "not-an-email" } });
  assert.equal(r.isError, true);
  assert.equal(store.all().length, 2);
});

