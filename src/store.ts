export interface Contact {
  name: string;
  email: string;
  phone: string;
  company: string;
  notes: string;
}

export interface ContactStore {
  /** Case-insensitive substring search across every field. */
  search(query: string, limit: number): Promise<Contact[]>;
  /** Appends exactly one row. Never edits or removes existing rows. */
  add(contact: Contact): Promise<void>;
}

export const FIELDS: (keyof Contact)[] = ["name", "email", "phone", "company", "notes"];

export function matches(contact: Contact, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return FIELDS.some((f) => contact[f].toLowerCase().includes(q));
}

/** In-memory store, used by the tests and by DEMO_MODE. */
export class MemoryStore implements ContactStore {
  constructor(private rows: Contact[] = []) {}

  async search(query: string, limit: number): Promise<Contact[]> {
    return this.rows.filter((c) => matches(c, query)).slice(0, limit);
  }

  async add(contact: Contact): Promise<void> {
    this.rows.push({ ...contact });
  }

  all(): Contact[] {
    return [...this.rows];
  }
}
