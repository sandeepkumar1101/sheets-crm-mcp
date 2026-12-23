# sheets-crm-mcp

A small remote [MCP](https://modelcontextprotocol.io) server that lets Claude use one Google Sheet as a simple CRM.

It exposes exactly two tools:

| Tool | What it does |
| --- | --- |
| `search_contacts` | Case-insensitive search across name, email, phone, company and notes. Read-only. |
| `add_contact` | Appends one new row. Refuses a duplicate email. |

There is no update, delete or bulk tool, so Claude has no way to change or remove existing rows.

## How it stays safe

- **No keys in code.** The server reads the sheet as a Google service account whose key lives only in the host's environment variables. The sheet is shared with that one account.
- **Secret connector URL.** Requests must carry `CONNECTOR_SECRET`, either in the path (`/mcp/<secret>`, which is what a claude.ai custom connector uses) or as a `Bearer` token. It is compared in constant time.
- **Append only, plain text.** Rows are written with `valueInputOption: RAW`, so text that starts with `=` is stored as text and never runs as a formula.
- **Input limits.** Every field has a length cap, emails are validated, and each IP gets 60 requests a minute.
- **Stateless.** Each request gets a fresh server, so nothing is kept between calls.

## Sheet layout

One tab (default name `Contacts`) with a header row and these columns:

| A | B | C | D | E |
| --- | --- | --- | --- | --- |
| Name | Email | Phone | Company | Notes |

## Setup

1. **Service account.** In Google Cloud, create a project, enable the Google Sheets API, create a service account and download a JSON key.
2. **Share the sheet** with the service account's email (`...@...iam.gserviceaccount.com`) as Editor.
3. **Deploy.** On [Render](https://render.com), create a Blueprint from this repo (it reads `render.yaml`). Fill in `SPREADSHEET_ID` and `GOOGLE_SERVICE_ACCOUNT_JSON`. Render generates `CONNECTOR_SECRET`. Any Node 20+ host works with the variables in `.env.example`.
4. **Connect Claude.** In claude.ai, go to Settings → Connectors → Add custom connector and paste `https://<your-host>/mcp/<CONNECTOR_SECRET>`.

Then ask Claude things like "find everyone at Acme" or "add Priya Shah, priya@example.com, met at the expo".

## Run locally

```bash
npm install
npm run dev      # in-memory demo sheet on http://localhost:3000/mcp/dev-secret-please-change-0123456789
npm test         # tool tests plus an end-to-end HTTP test
```

Try it with the MCP Inspector:

```bash
npx @modelcontextprotocol/inspector
# Transport: Streamable HTTP, URL: http://localhost:3000/mcp/dev-secret-please-change-0123456789
```

## Project layout

```
src/server.ts       the two MCP tools
src/googleSheet.ts  Google Sheets read and append
src/store.ts        store interface and in-memory store
src/index.ts        HTTP server, secret check, rate limit
test/               tests (node:test)
```

## License

MIT
