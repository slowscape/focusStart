// All state changes (mirror of app/core/service.py). No DOM.
// The UI calls these, then re-renders and saves. Keep this in step with the Python service:
// the same rules on both sides keep a data file moving between them meaningful.
import * as dates from "./dates.js";
import { localDateOf, toIso } from "./dates.js";
import * as md from "./notes.js";
import * as progress from "./progress.js";
import { TAG_COLORS, newId, remainingSteps, doneSteps, stepsInOrder, tagIds, repeatOf, taskDone, stepDone, cmp } from "./models.js";

export const UNDO_KEEP = 30;
const fold = (s) => s.trim().toLowerCase();
const uniq = (xs) => [...new Set(xs)];

export class Service {
  constructor(data, clock = () => new Date()) {
    this.data = data;
    this.clock = clock;
    this._undo = new Map();
    this.version = 0;
  }

  // ---------- basics
  today() { return dates.isoDate(this.clock()); }
  nowIso() { return toIso(this.clock()); }
  _changed() { this.version++; }
  task(id) { return this.data.tasks.find((t) => t.id === id) || null; }
  _task(id) {
    const t = this.task(id);
    if (!t) throw new Error(`no task ${id}`);
    return t;
  }
  listById(id) { return this.data.lists.find((l) => l.id === id) || null; }
  defaultListId() { return this.lists()[0].id; }
  _dateStr(d) {
    if (d === null || d === undefined || d === "") return null;
    if (!dates.isValidDate(d)) throw new Error(`bad date ${d}`);
    return d;
  }

  // ---------- queries
  _sorted(tasks) { return [...tasks].sort((a, b) => a.order - b.order || cmp(a.created_at, b.created_at)); }
  myDay() {
    const today = this.today();
    return this._sorted(this.data.tasks.filter((t) => progress.inMyDay(t, today)));
  }
  upcoming() {
    const today = this.today();
    return this.data.tasks.filter((t) => !taskDone(t) && t.planned_date && t.planned_date > today)
      .sort((a, b) => cmp(a.planned_date, b.planned_date) || a.order - b.order || cmp(a.created_at, b.created_at));
  }
  undated() { return this._sorted(this.data.tasks.filter((t) => !taskDone(t) && !t.planned_date)); }
  listTasks(listId) { return this._sorted(this.data.tasks.filter((t) => t.list_id === listId && !taskDone(t))); }
  lists() { return [...this.data.lists].sort((a, b) => a.order - b.order); }
  incompleteCount(listId) { return this.data.tasks.filter((t) => t.list_id === listId && !taskDone(t)).length; }
  progress() { return progress.compute(this.data, this.today()); }

  nextTaskAfter(taskId) {
    const current = this.task(taskId);
    const items = this.myDay().filter((t) => t.id !== taskId);
    if (!items.length) return null;
    if (!current) return items[0];
    return items.find((t) => t.order > current.order || (t.order === current.order && t.created_at > current.created_at)) || items[0];
  }

  // ---------- tasks
  _nextOrder() { return Math.max(-1, ...this.data.tasks.map((t) => t.order)) + 1; }

  addTask(title, plannedDate = null, listId = null, tags = []) {
    title = title.trim();
    if (!title) throw new Error("empty title");
    if (!listId || !this.listById(listId)) listId = this.defaultListId();
    const t = { id: newId(), list_id: listId, title, notes: "", planned_date: this._dateStr(plannedDate),
      created_at: this.nowIso(), completed_at: null, order: this._nextOrder(), steps: [] };
    const ok = uniq((tags || []).filter((i) => this.tagById(i)));
    if (ok.length) t.tags = ok;
    this.data.tasks.push(t);
    this._changed();
    return t;
  }

  updateTask(taskId, fields) {
    const t = this._task(taskId);
    if ("title" in fields && fields.title.trim()) t.title = fields.title.trim();
    if ("notes" in fields) t.notes = fields.notes;
    if ("planned_date" in fields) t.planned_date = this._dateStr(fields.planned_date);
    if ("list_id" in fields && this.listById(fields.list_id)) t.list_id = fields.list_id;
    this._changed();
    return t;
  }

  deleteTask(taskId, includeCompleted = false) {
    const t = this._task(taskId);
    if (taskDone(t) && !includeCompleted) throw new Error("completed tasks cannot be deleted");
    this.data.tasks.splice(this.data.tasks.indexOf(t), 1);
    this._changed();
  }

  /** Put a deleted task back (the web's undo for Delete). */
  restoreTask(task, index) {
    if (this.task(task.id)) return;
    this.data.tasks.splice(Math.min(index, this.data.tasks.length), 0, task);
    this._changed();
  }

  reorderTasks(ids) {
    const tasks = uniq(ids).map((i) => this.task(i)).filter(Boolean);
    const slots = tasks.map((t) => t.order).sort((a, b) => a - b);
    tasks.forEach((t, i) => { t.order = slots[i]; });
    this._changed();
  }

  setRepeat(taskId, rule) {
    const t = this._task(taskId);
    if (dates.REPEATS.includes(rule)) t.repeat = rule; else delete t.repeat;
    this._changed();
  }

  _spawnRepeat(t) {
    const rule = repeatOf(t);
    if (!rule) return null;
    const next = dates.nextOccurrence(rule, t.planned_date, this.today());
    const { completed_open, ...rest } = t;   // eslint-disable-line no-unused-vars
    const copy = { ...structuredClone(rest), id: newId(), created_at: this.nowIso(), completed_at: null,
      planned_date: next, order: this._nextOrder(), steps: [] };
    for (const s of stepsInOrder(t)) {
      const c = { id: newId(), text: s.text, order: s.order, created_at: copy.created_at, done_at: null };
      if (s.notes) c.notes = s.notes;
      copy.steps.push(c);
    }
    this.data.tasks.push(copy);
    return copy;
  }

  // ---------- steps
  step(t, stepId) { return t.steps.find((s) => s.id === stepId) || null; }

  addStep(taskId, text) {
    text = text.trim();
    if (!text) throw new Error("empty step");
    const t = this._task(taskId);
    const s = { id: newId(), text, order: Math.max(-1, ...t.steps.map((x) => x.order)) + 1,
      created_at: this.nowIso(), done_at: null };
    t.steps.push(s);
    if (taskDone(t)) t.completed_at = null;   // adding work to a finished task reopens it
    this._changed();
    return s;
  }

  editStep(taskId, stepId, text) {
    text = text.trim();
    const s = this.step(this._task(taskId), stepId);
    if (s && text) { s.text = text; this._changed(); }
  }

  setStepNotes(taskId, stepId, notes) {
    const s = this.step(this._task(taskId), stepId);
    if (s && (s.notes || "") !== notes) {
      if (notes) s.notes = notes; else delete s.notes;
      this._changed();
    }
  }

  deleteStep(taskId, stepId) {
    const t = this._task(taskId);
    const s = this.step(t, stepId);
    if (s && !stepDone(s)) { t.steps.splice(t.steps.indexOf(s), 1); this._changed(); }
  }

  moveStep(taskId, stepId, newIndex) {
    const t = this._task(taskId);
    const rem = remainingSteps(t);
    const s = this.step(t, stepId);
    if (!s || !rem.includes(s)) return;
    const slots = rem.map((x) => x.order);
    rem.splice(rem.indexOf(s), 1);
    rem.splice(Math.max(0, Math.min(newIndex, rem.length)), 0, s);
    rem.forEach((x, i) => { x.order = slots[i]; });
    this._changed();
  }

  // ---------- completion
  _remember(rec) {
    const token = newId();
    this._undo.set(token, rec);
    while (this._undo.size > UNDO_KEEP) this._undo.delete(this._undo.keys().next().value);
    return token;
  }

  _tasksCompletedToday() {
    const today = this.today();
    return this.data.tasks.filter((t) => taskDone(t) && localDateOf(t.completed_at) === today).length;
  }

  _finish(kind, t, step, ts, completedTask, stepIndex, remainingBefore, firstTask, prevFloor, prevDate) {
    const spawned = completedTask ? this._spawnRepeat(t) : null;
    const p = this.progress();
    const today = this.today();
    const s = this.data.settings;
    let dayComplete = false, allClear = false, addedDay = null;
    if (p.remaining === 0 && p.done >= 1 && remainingBefore > 0) {
      if (!s.days_completed.includes(today)) { s.days_completed.push(today); addedDay = today; dayComplete = true; }
      else allClear = true;
    }
    const token = this._remember({ kind, taskId: t.id, stepId: step ? step.id : null, doneAt: ts, completedTask,
      addedDay, prevFloor, prevDate, spawnedId: spawned ? spawned.id : null });
    this._changed();
    return { token, taskId: t.id, stepId: step ? step.id : null, taskCompleted: completedTask, stepIndex,
      firstTaskToday: firstTask && completedTask, dayComplete, allClearAgain: allClear,
      tasksToday: p.tasksDone, stepsToday: p.stepsDone, repeatDate: spawned ? spawned.planned_date : null };
  }

  _floor() {
    const dp = this.data.settings.day_progress || {};
    return [Number(dp.floor || 0), dp.date ?? null];
  }

  completeStep(taskId, stepId) {
    const t = this._task(taskId);
    const s = this.step(t, stepId);
    if (!s || stepDone(s)) throw new Error("step not completable");
    const [pf, pd] = this._floor();
    const remainingBefore = this.progress().remaining;
    const firstTask = this._tasksCompletedToday() === 0;
    const stepIndex = t.steps.filter(stepDone).length;
    const ts = this.nowIso();
    s.done_at = ts;
    let completed = false;
    if (!taskDone(t) && !remainingSteps(t).length) { t.completed_at = ts; completed = true; }
    return this._finish("step", t, s, ts, completed, stepIndex, remainingBefore, firstTask, pf, pd);
  }

  completeTask(taskId) {
    const t = this._task(taskId);
    if (taskDone(t)) throw new Error("already complete");
    const [pf, pd] = this._floor();
    const remainingBefore = this.progress().remaining;
    const firstTask = this._tasksCompletedToday() === 0;
    const ts = this.nowIso();
    t.completed_at = ts;
    return this._finish("task", t, null, ts, true, t.steps.filter(stepDone).length, remainingBefore, firstTask, pf, pd);
  }

  undo(token) {
    const rec = this._undo.get(token);
    if (!rec) return { ok: false };
    this._undo.delete(token);
    const t = this.task(rec.taskId);
    if (!t) return { ok: false };
    let reopened = false;
    if (rec.kind === "step") {
      const s = this.step(t, rec.stepId);
      if (!s || s.done_at !== rec.doneAt) return { ok: false };
      s.done_at = null;
    }
    if (rec.completedTask && t.completed_at === rec.doneAt) { t.completed_at = null; reopened = true; }
    else if (rec.kind === "task") return { ok: false };
    if (rec.spawnedId) {
      const copy = this.task(rec.spawnedId);
      if (copy && !taskDone(copy)) this.data.tasks.splice(this.data.tasks.indexOf(copy), 1);
    }
    let revoked = false;
    const st = this.data.settings;
    if (rec.addedDay && st.days_completed.includes(rec.addedDay)) {
      st.days_completed.splice(st.days_completed.indexOf(rec.addedDay), 1);
      revoked = true;
    }
    const dp = st.day_progress;
    const today = this.today();
    if (dp && dp.date === today) {
      const computed = progress.compute(this.data, today, false).computed;
      const prev = rec.prevDate === today ? rec.prevFloor : 0;
      dp.floor = Math.min(Number(dp.floor || 0), Math.max(prev, computed));
    }
    this._changed();
    return { ok: true, dayCompleteRevoked: revoked, taskReopened: reopened };
  }

  restoreStep(taskId, stepId) {
    const t = this._task(taskId);
    const s = this.step(t, stepId);
    if (!s || !stepDone(s)) return;
    s.done_at = null;
    if (taskDone(t)) t.completed_at = null;
    this._changed();
  }

  completedSteps(taskId) { return doneSteps(this._task(taskId)); }

  setCompletedOpen(taskId, open) {
    const t = this._task(taskId);
    if (open) t.completed_open = true; else delete t.completed_open;
    this._changed();
  }

  // ---------- lists
  findList(name) {
    const key = fold(name);
    return key ? this.lists().find((l) => l.name.toLowerCase() === key) || null : null;
  }
  matchLists(query) {
    const q = fold(query);
    const lists = this.lists();
    if (!q) return lists;
    const starts = lists.filter((l) => l.name.toLowerCase().startsWith(q));
    return [...starts, ...lists.filter((l) => l.name.toLowerCase().includes(q) && !starts.includes(l))];
  }
  ensureList(name) { return this.findList(name) || this.addList(name); }
  addList(name) {
    name = name.trim();
    if (!name) throw new Error("empty name");
    const l = { id: newId(), name, order: Math.max(-1, ...this.data.lists.map((x) => x.order)) + 1 };
    this.data.lists.push(l);
    this._changed();
    return l;
  }
  reorderLists(ids) {
    const order = new Map(uniq(ids).map((id, i) => [id, i]));
    const rest = this.lists().filter((l) => !order.has(l.id));
    const named = this.data.lists.filter((l) => order.has(l.id)).sort((a, b) => order.get(a.id) - order.get(b.id));
    [...named, ...rest].forEach((l, i) => { l.order = i; });
    this._changed();
  }
  renameList(listId, name) {
    const l = this.listById(listId);
    if (l && name.trim()) { l.name = name.trim(); this._changed(); }
  }
  deleteList(listId, moveTo = null) {
    const l = this.listById(listId);
    if (!l) return;
    if (this.data.lists.length === 1) throw new Error("cannot delete the last list");
    const owned = this.data.tasks.filter((t) => t.list_id === listId);
    if (owned.length) {
      if (!moveTo || moveTo === listId || !this.listById(moveTo)) throw new Error("choose a list to move tasks to");
      for (const t of owned) t.list_id = moveTo;   // completed tasks move too, so history is kept
    }
    this.data.lists.splice(this.data.lists.indexOf(l), 1);
    this._changed();
  }

  // ---------- tags
  tags() { return [...this.data.tags].sort((a, b) => a.order - b.order); }
  tagById(id) { return this.data.tags.find((g) => g.id === id) || null; }
  findTag(name) {
    const key = fold(name);
    return key ? this.tags().find((g) => g.name.toLowerCase() === key) || null : null;
  }
  matchTags(query) {
    const q = fold(query);
    const tags = this.tags();
    if (!q) return tags;
    const starts = tags.filter((g) => g.name.toLowerCase().startsWith(q));
    return [...starts, ...tags.filter((g) => g.name.toLowerCase().includes(q) && !starts.includes(g))];
  }
  addTag(name, color = null) {
    name = name.trim();
    if (!name) throw new Error("empty name");
    const g = { id: newId(), name, color: color || TAG_COLORS[this.data.tags.length % TAG_COLORS.length],
      order: Math.max(-1, ...this.data.tags.map((x) => x.order)) + 1 };
    this.data.tags.push(g);
    this._changed();
    return g;
  }
  ensureTag(name) { return this.findTag(name) || this.addTag(name); }
  updateTag(tagId, name = null, color = null) {
    const g = this.tagById(tagId);
    if (!g) return;
    if (name && name.trim()) g.name = name.trim();
    if (color) g.color = color;
    this._changed();
  }
  deleteTag(tagId) {
    const g = this.tagById(tagId);
    if (!g) return;
    this.data.tags.splice(this.data.tags.indexOf(g), 1);
    for (const x of [...this.data.notes, ...this.data.tasks]) {
      if (tagIds(x).includes(tagId)) {
        const rest = tagIds(x).filter((i) => i !== tagId);
        if (rest.length) x.tags = rest; else delete x.tags;
      }
    }
    this._changed();
  }
  setTaskTags(taskId, ids) {
    const t = this._task(taskId);
    const ok = uniq(ids).filter((i) => this.tagById(i));
    if (ok.length) t.tags = ok; else delete t.tags;
    this._changed();
  }

  // ---------- notes
  note(id) { return this.data.notes.find((n) => n.id === id) || null; }
  notes(query = "") {
    const names = Object.fromEntries(this.data.tags.map((g) => [g.id, g.name]));
    const hits = this.data.notes.filter((n) => md.matches(n.body, query, tagIds(n).filter((i) => i in names).map((i) => names[i])));
    hits.sort((a, b) => cmp(b.updated_at, a.updated_at));
    return [...hits.filter((n) => n.pinned), ...hits.filter((n) => !n.pinned)];
  }
  addNote(body = "") {
    const now = this.nowIso();
    const n = { id: newId(), body, created_at: now, updated_at: now, pinned: false };
    this.data.notes.push(n);
    this._changed();
    return n;
  }
  updateNote(id, body) {
    const n = this.note(id);
    if (n && n.body !== body) { n.body = body; n.updated_at = this.nowIso(); this._changed(); }
  }
  setNotePinned(id, pinned) {
    const n = this.note(id);
    if (n && n.pinned !== Boolean(pinned)) { n.pinned = Boolean(pinned); this._changed(); }
  }
  setNoteTags(id, ids) {
    const n = this.note(id);
    if (!n) return;
    const ok = uniq(ids).filter((i) => this.tagById(i));
    if (ok.length) n.tags = ok; else delete n.tags;
    this._changed();
  }
  toggleNoteCheck(id, line) {
    const n = this.note(id);
    if (n) this.updateNote(id, md.toggleCheck(n.body, line));
  }
  deleteNote(id) {
    const n = this.note(id);
    if (n) { this.data.notes.splice(this.data.notes.indexOf(n), 1); this._changed(); }
  }
  dropNoteIfEmpty(id) {
    const n = this.note(id);
    if (n && !n.body.trim() && !tagIds(n).length && !n.pinned) { this.deleteNote(id); return true; }
    return false;
  }

  // ---------- settings
  setSetting(name, value) { this.data.settings[name] = value; this._changed(); }

  // ---------- bringing tasks in (pasted text, or a list scanned from a QR code)
  /** Plain lines -> new tasks: each line is a task; indented lines (a tab or two spaces) under
   *  a task are its steps. Bullet/checkbox markers are dropped. Returns the new tasks. */
  addFromText(text, plannedDate = null, listId = null) {
    const made = [];
    for (const raw of md.splitLines(text)) {
      if (!raw.trim()) continue;
      const step = /^(\t| {2,})/.test(raw) && made.length;
      const words = raw.replace(/^\s*([-*] |\[[ xX]\] )?/, "").trim();
      if (!words) continue;
      if (step) this.addStep(made[made.length - 1].id, words);
      else made.push(this.addTask(words, plannedDate, listId));
    }
    return made;
  }
}
