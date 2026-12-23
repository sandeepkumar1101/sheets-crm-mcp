import { sheets, auth } from "@googleapis/sheets";
import { Contact, ContactStore, FIELDS, matches } from "./store.js";

export interface SheetConfig {
  spreadsheetId: string;
  tab: string;
  /** The service account key JSON, read from the environment, never from code. */
  serviceAccountJson: string;
}

/**
 * Reads and appends rows in one tab whose columns are, in order:
 * Name | Email | Phone | Company | Notes (row 1 is the header).
 *
 * The service account only needs the sheet shared with it as Editor.
 * Its key is scoped to the spreadsheets API alone.
 */
export class GoogleSheetStore implements ContactStore {
  private api;

  constructor(private cfg: SheetConfig) {
    const key = JSON.parse(cfg.serviceAccountJson);
    const client = new auth.JWT({
      email: key.client_email,
      key: key.private_key,
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });
    this.api = sheets({ version: "v4", auth: client });
  }

  private get range() {
    return `'${this.cfg.tab.replace(/'/g, "''")}'!A:E`;
  }

  async search(query: string, limit: number): Promise<Contact[]> {
    const res = await this.api.spreadsheets.values.get({
      spreadsheetId: this.cfg.spreadsheetId,
      range: this.range,
    });
    const rows = (res.data.values ?? []).slice(1); // skip header
    const contacts = rows.map((r) =>
      Object.fromEntries(FIELDS.map((f, i) => [f, String(r[i] ?? "")])) as unknown as Contact,
    );
    return contacts.filter((c) => matches(c, query)).slice(0, limit);
  }

  async add(contact: Contact): Promise<void> {
    await this.api.spreadsheets.values.append({
      spreadsheetId: this.cfg.spreadsheetId,
      range: this.range,
      // RAW stores text exactly as given: a value starting with "=" is never run as a formula.
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      requestBody: { values: [FIELDS.map((f) => contact[f])] },
    });
  }
}
