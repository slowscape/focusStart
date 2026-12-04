// The data file (mirror of app/core/models.py). No DOM.
//
// The web app keeps the very same JSON as the desktop app's data.json, so a file can move
// between them in either direction. Records stay plain JSON objects: any key this code doesn't
// know (written by the desktop app or a newer build) simply stays on the object and is saved
// back. Python keeps those keys in `extra`; here they are just there. Known keys are checked
// and cleaned on load, like the Python from_dict methods.
import { isValidDate, isValidTimestamp } from "./dates.js";

export const SCHEMA_VERSION = 1;
export const EFFECTS = ["full", "calm", "off"];
export const APPEARANCES = ["system", "light", "dark"];
export const WEEK_STARTS = ["monday", "sunday"];
// Friendly, distinct, readable on light and dark. No red (SPEC section 9).
export const TAG_COLORS = ["#4f8ff7", "#2bb3a3", "#5cb85c", "#e0b028", "#f0883e", "#a371f7", "#e86bb0", "#8b949e"];

export class SchemaTooNewError extends Error {}

export function newId() {
  if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 3) | 8).toString(16);
  });
}

function reqStr(d, key) {
  if (typeof d[key] !== "string") throw new Error(`${key} must be a string`);
  return d[key];
}
function optStr(d, key) {
  const v = d[key];
  if (v !== undefined && v !== null && typeof v !== "string") throw new Error(`${key} must be a string or null`);
  return v ?? null;
}
function ts(v) {
  if (v !== null && !isValidTimestamp(v)) throw new Error(`bad timestamp ${v}`);
  return v;
}
function int(v, dflt = 0) {
  const n = Number(v ?? dflt);
  if (!Number.isFinite(n)) throw new Error("bad number");
  return Math.trunc(n);
}

export function cleanStep(d) {
  const s = { ...d };
  s.id = reqStr(d, "id");
  s.text = reqStr(d, "text");
  s.order = int(d.order);
  s.created_at = ts(reqStr(d, "created_at"));
  s.done_at = ts(optStr(d, "done_at"));
  if (typeof d.notes === "string" && d.notes) s.notes = d.notes; else delete s.notes;
  return s;
}

export function cleanTask(d) {
  const t = { ...d };
  if (d.steps !== undefined && !Array.isArray(d.steps)) throw new Error("steps must be a list");
  const notes = d.notes || "";
  if (typeof notes !== "string") throw new Error("notes must be a string");
  t.id = reqStr(d, "id");
  t.list_id = reqStr(d, "list_id");
  t.title = reqStr(d, "title");
  t.notes = notes;
  t.planned_date = optStr(d, "planned_date");
  if (t.planned_date !== null && !isValidDate(t.planned_date)) throw new Error("bad planned_date");
  t.created_at = ts(reqStr(d, "created_at"));
  t.completed_at = ts(optStr(d, "completed_at"));
  t.order = int(d.order);
  t.steps = (d.steps || []).map(cleanStep);
  return t;
}

export function cleanNote(d) {
  const n = { ...d };
  n.id = reqStr(d, "id");
  n.body = typeof d.body === "string" ? d.body : "";
  n.created_at = ts(reqStr(d, "created_at"));
  n.updated_at = ts(typeof d.updated_at === "string" ? d.updated_at : n.created_at);
  n.pinned = Boolean(d.pinned);
  return n;
}

export function cleanList(d) {
  return { ...d, id: reqStr(d, "id"), name: reqStr(d, "name"), order: int(d.order) };
}

export function cleanTag(d) {
  return { ...d, id: reqStr(d, "id"), name: reqStr(d, "name"),
    color: typeof d.color === "string" ? d.color : TAG_COLORS[0], order: int(d.order) };
}

export function defaultSettings() {
  return { sound: true, volume: 0.7, effects: "full", week_starts: "monday", appearance: "system",
    day_progress: { date: null, floor: 0.0 }, days_completed: [], window: null,
    pomodoro: {}, background: { enabled: false, folder: "", interval: 15 } };
}

export function cleanSettings(d) {
  // Keys this app doesn't use (window, pomodoro, background, ...) are kept as they are;
  // the desktop app cleans its own on load.
  const s = { ...defaultSettings(), ...(d && typeof d === "object" ? d : {}) };
  s.sound = d && "sound" in d ? Boolean(d.sound) : true;
  const v = Number(s.volume);
  s.volume = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.7;
  if (!EFFECTS.includes(s.effects)) s.effects = "full";
  if (!WEEK_STARTS.includes(s.week_starts)) s.week_starts = "monday";
  if (!APPEARANCES.includes(s.appearance)) s.appearance = "system";
  const dp = s.day_progress;
  s.day_progress = dp && typeof dp === "object" && Number.isFinite(Number(dp.floor ?? 0))
    ? { ...dp, date: dp.date ?? null, floor: Number(dp.floor ?? 0) } : { date: null, floor: 0.0 };
  s.days_completed = Array.isArray(s.days_completed) ? s.days_completed.filter((x) => typeof x === "string") : [];
  return s;
}

export function newData(clockNowIso) {
  return { schema_version: SCHEMA_VERSION, settings: defaultSettings(),
    lists: [{ id: newId(), name: "Tasks", order: 0 }], tasks: [], tags: [], notes: [] };
}

/** Parsed JSON -> clean app data. Throws on anything malformed; SchemaTooNewError on newer files. */
export function fromJson(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("root must be an object");
  const version = raw.schema_version ?? SCHEMA_VERSION;
  if (!Number.isInteger(version)) throw new Error("bad schema_version");
  if (version > SCHEMA_VERSION)
    throw new SchemaTooNewError(`This file uses data format v${version}; this app understands v${SCHEMA_VERSION}.`);
  const lists = raw.lists ?? [], tasks = raw.tasks ?? [];
  if (!Array.isArray(lists) || !Array.isArray(tasks)) throw new Error("lists and tasks must be arrays");
  const data = {
    ...raw,
    schema_version: version,
    settings: cleanSettings(raw.settings || {}),
    lists: lists.map(cleanList),
    tasks: tasks.map(cleanTask),
    tags: (Array.isArray(raw.tags) ? raw.tags : []).filter((x) => x && typeof x === "object").map(cleanTag),
    notes: (Array.isArray(raw.notes) ? raw.notes : []).filter((x) => x && typeof x === "object").map(cleanNote),
  };
  if (!data.lists.length) data.lists.push({ id: newId(), name: "Tasks", order: 0 });
  const ids = new Set(data.lists.map((l) => l.id));
  for (const t of data.tasks) if (!ids.has(t.list_id)) t.list_id = data.lists[0].id;   // repair orphans
  return data;
}

// ---- small accessors for keys the desktop keeps in `extra`
export const isDone = (x) => x.completed_at != null || x.done_at != null;
export const stepDone = (s) => s.done_at != null;
export const taskDone = (t) => t.completed_at != null;
export const remainingSteps = (t) => t.steps.filter((s) => !stepDone(s)).sort((a, b) => a.order - b.order);
export const doneSteps = (t) => t.steps.filter(stepDone).sort((a, b) => cmp(a.done_at || "", b.done_at || ""));
export const stepsInOrder = (t) => [...t.steps].sort((a, b) => a.order - b.order);
export const tagIds = (x) => (Array.isArray(x.tags) ? x.tags.filter((i) => typeof i === "string") : []);
export const repeatOf = (t) => (typeof t.repeat === "string" ? t.repeat : "");
export const completedOpen = (t) => Boolean(t.completed_open);

export function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
