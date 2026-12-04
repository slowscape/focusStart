// Load/save the data in the browser (the web's app/core/store.py). No DOM beyond `storage`.
// - One key holds the whole data file (a single setItem is atomic).
// - A daily copy is kept before the first save of each day; the newest 14 stay.
// - Unreadable data: kept aside and the newest readable daily copy is used.
// - Refuses data written by a newer version (never overwrites it).
import { fromJson, newData, SchemaTooNewError } from "./models.js";
import { isoDate } from "./dates.js";

export const KEY = "steptask.data";
export const BACKUP_PREFIX = "steptask.backup.";
export const BACKUP_KEEP = 14;

export class Store {
  constructor(storage = globalThis.localStorage, today = () => isoDate(new Date())) {
    this.storage = storage;
    this.today = today;
    this.readOnly = false;   // set when the data is newer than this app (never overwrite it)
  }

  backups() {   // newest first: [{day, key}]
    const out = [];
    for (let i = 0; i < this.storage.length; i++) {
      const k = this.storage.key(i);
      if (k && k.startsWith(BACKUP_PREFIX)) out.push({ day: k.slice(BACKUP_PREFIX.length), key: k });
    }
    return out.sort((a, b) => (a.day < b.day ? 1 : -1));
  }

  /** {data, notice, isNew} */
  load() {
    const raw = this.storage.getItem(KEY);
    if (raw === null) return { data: newData(), notice: null, isNew: true };
    try {
      return { data: fromJson(JSON.parse(raw)), notice: null, isNew: false };
    } catch (e) {
      if (e instanceof SchemaTooNewError) { this.readOnly = true; throw e; }
      this.storage.setItem("steptask.unreadable." + Date.now(), raw);   // keep it aside
      for (const b of this.backups()) {
        try {
          const data = fromJson(JSON.parse(this.storage.getItem(b.key)));
          this.save(data);
          return { data, notice: `Your data couldn't be read, so StepTask restored the copy from ${b.day}.`, isNew: false };
        } catch { /* try the next one */ }
      }
      return { data: newData(), notice: "Your data couldn't be read. StepTask started fresh (the old data is kept aside).", isNew: true };
    }
  }

  save(data) {
    if (this.readOnly) return;
    const text = JSON.stringify(data, null, 2);
    const day = this.today();
    const prev = this.storage.getItem(KEY);
    if (prev !== null && this.storage.getItem(BACKUP_PREFIX + day) === null) {
      this.storage.setItem(BACKUP_PREFIX + day, prev);
      for (const b of this.backups().slice(BACKUP_KEEP)) this.storage.removeItem(b.key);
    }
    try {
      this.storage.setItem(KEY, text);
    } catch (e) {
      // Out of space: drop the oldest copies and try once more.
      for (const b of this.backups().slice(3)) this.storage.removeItem(b.key);
      this.storage.setItem(KEY, text);
    }
  }
}

/** Data from an imported file (text). Throws with a friendly message. */
export function parseImport(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error("That file isn't StepTask data (it isn't JSON)."); }
  // Any JSON object would load as an empty app; ask for the arrays StepTask always writes.
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.tasks) || !Array.isArray(raw.lists))
    throw new Error("That file isn't StepTask data.");
  try { return fromJson(raw); } catch (e) {
    if (e instanceof SchemaTooNewError) throw e;
    throw new Error("That file isn't StepTask data (" + e.message + ").");
  }
}

/** A Storage stand-in for tests. */
export class MemoryStorage {
  constructor() { this.m = new Map(); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}
