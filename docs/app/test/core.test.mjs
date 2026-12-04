// Core tests for the web app (run: node --test docs/app/test/). They mirror tests/*.py so the
// JavaScript core keeps the desktop's rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Service } from "../js/core/service.js";
import { newData, fromJson, remainingSteps, stepsInOrder, taskDone, stepDone } from "../js/core/models.js";
import * as dates from "../js/core/dates.js";
import * as history from "../js/core/history.js";
import * as md from "../js/core/notes.js";
import { Store, MemoryStorage, KEY, BACKUP_PREFIX, parseImport } from "../js/core/store.js";
import { SchemaTooNewError } from "../js/core/models.js";

const TODAY = "2026-11-16";
function makeClock(y = 2026, m = 11, d = 16, h = 9) {
  const c = () => new Date(c.t);
  c.t = new Date(y, m - 1, d, h).getTime();
  c.advanceDays = (n) => { const x = new Date(c.t); x.setDate(x.getDate() + n); c.t = x.getTime(); };
  c.advanceMin = (n) => { c.t += n * 60000; };
  c.set = (y2, m2, d2, h2 = 9) => { c.t = new Date(y2, m2 - 1, d2, h2).getTime(); };
  return c;
}
function setup() {
  const clock = makeClock();
  return { svc: new Service(newData(), clock), clock };
}
const clone = (x) => JSON.parse(JSON.stringify(x));
const order = (t) => stepsInOrder(t).map((s) => s.text);

// ---------------------------------------------------------------- service
test("first run has one list", () => {
  assert.deepEqual(newData().lists.map((l) => l.name), ["Tasks"]);
});

test("rollover", () => {
  const { svc, clock } = setup();
  const y = svc.addTask("from yesterday", "2026-11-15");
  const t = svc.addTask("today", TODAY);
  const tm = svc.addTask("tomorrow", "2026-11-17");
  const none = svc.addTask("someday", null);
  const ids = svc.myDay().map((x) => x.id);
  assert.ok(ids.includes(y.id) && ids.includes(t.id));
  assert.ok(!ids.includes(tm.id) && !ids.includes(none.id));
  assert.deepEqual(svc.upcoming().map((x) => x.id), [tm.id]);
  clock.advanceDays(1);
  assert.ok(svc.myDay().map((x) => x.id).includes(tm.id));
});

test("step completion and undo restore exact state", () => {
  const { svc } = setup();
  const t = svc.addTask("t", TODAY);
  const a = svc.addStep(t.id, "a");
  svc.addStep(t.id, "b");
  const before = clone(svc.data);
  const c = svc.completeStep(t.id, a.id);
  assert.ok(!c.taskCompleted && c.stepIndex === 0);
  assert.ok(svc.undo(c.token).ok);
  const after = clone(svc.data);
  delete before.settings.day_progress; delete after.settings.day_progress;
  assert.deepEqual(after, before);
});

test("last step completes task and undo reopens", () => {
  const { svc } = setup();
  const t = svc.addTask("t", TODAY);
  const a = svc.addStep(t.id, "a"), b = svc.addStep(t.id, "b");
  svc.completeStep(t.id, a.id);
  const c = svc.completeStep(t.id, b.id);
  assert.ok(c.taskCompleted && taskDone(t) && c.stepIndex === 1);
  const r = svc.undo(c.token);
  assert.ok(r.ok && r.taskReopened && !taskDone(t));
  assert.deepEqual(remainingSteps(t).map((s) => s.id), [b.id]);
});

test("undo of an older token does not clobber later work", () => {
  const { svc } = setup();
  const t = svc.addTask("t", TODAY);
  const [a, b] = ["a", "b", "c"].map((x) => svc.addStep(t.id, x));
  const ca = svc.completeStep(t.id, a.id);
  svc.completeStep(t.id, b.id);
  svc.undo(ca.token);
  assert.ok(!stepDone(a) && stepDone(b));
});

test("move step keeps done steps in place; restore keeps position", () => {
  const { svc } = setup();
  const t = svc.addTask("t", TODAY);
  const [, b, , d] = ["a", "b", "c", "d"].map((x) => svc.addStep(t.id, x));
  svc.completeStep(t.id, b.id);
  svc.moveStep(t.id, d.id, 0);
  assert.deepEqual(order(t), ["d", "b", "a", "c"]);
  assert.deepEqual(remainingSteps(t).map((x) => x.text), ["d", "a", "c"]);
  const u = svc.addTask("u", TODAY);
  const [a2] = ["a", "b", "c"].map((x) => svc.addStep(u.id, x));
  svc.completeStep(u.id, a2.id);
  svc.restoreStep(u.id, a2.id);
  assert.deepEqual(order(u), ["a", "b", "c"]);
});

test("manual complete does not complete steps", () => {
  const { svc } = setup();
  const t = svc.addTask("t", TODAY);
  svc.addStep(t.id, "a");
  svc.completeTask(t.id);
  assert.ok(taskDone(t) && !t.steps.some(stepDone));
});

test("next task after wraps", () => {
  const { svc } = setup();
  const [a, b, c] = ["a", "b", "c"].map((x) => svc.addTask(x, TODAY));
  assert.equal(svc.nextTaskAfter(a.id).id, b.id);
  assert.equal(svc.nextTaskAfter(c.id).id, a.id);
  svc.completeTask(b.id);
  assert.equal(svc.nextTaskAfter(b.id).id, c.id);
});

test("delete rules and delete list moves tasks", () => {
  const { svc } = setup();
  const t = svc.addTask("t", TODAY);
  svc.completeTask(t.id);
  assert.throws(() => svc.deleteTask(t.id));
  svc.deleteTask(t.id, true);
  assert.equal(svc.task(t.id), null);
  const home = svc.addList("Home");
  const h = svc.addTask("h", null, home.id);
  assert.throws(() => svc.deleteList(home.id));
  svc.deleteList(home.id, svc.defaultListId());
  assert.equal(h.list_id, svc.defaultListId());
  assert.throws(() => svc.deleteList(svc.defaultListId()));
});

test("lists match any case and keep their own", () => {
  const { svc } = setup();
  svc.ensureList("Work");
  assert.equal(svc.ensureList("work").name, "Work");
  assert.equal(svc.lists().length, 2);
  assert.deepEqual(svc.matchLists("or").map((l) => l.name), ["Work"]);
  const home = svc.addList("Home");
  const first = svc.lists()[0];
  const work = svc.findList("WORK");
  svc.reorderLists([work.id, first.id, home.id]);
  assert.deepEqual(svc.lists().map((l) => l.name), ["Work", "Tasks", "Home"]);
});

test("reorder tasks keeps other tasks in place", () => {
  const { svc } = setup();
  const [a, b, c, d] = ["a", "b", "c", "d"].map((x) => svc.addTask(x, TODAY));
  svc.reorderTasks([d.id, b.id]);          // only b and d in view: they swap slots
  const byOrder = [a, b, c, d].sort((x, y) => x.order - y.order).map((x) => x.title);
  assert.deepEqual(byOrder, ["a", "d", "c", "b"]);
});

test("completed_open and step notes persist compactly", () => {
  const { svc } = setup();
  const t = svc.addTask("t", TODAY);
  const s = svc.addStep(t.id, "s");
  assert.ok(!("completed_open" in t));
  svc.setCompletedOpen(t.id, true);
  assert.equal(t.completed_open, true);
  svc.setCompletedOpen(t.id, false);
  assert.ok(!("completed_open" in t));
  svc.setStepNotes(t.id, s.id, "hi");
  assert.equal(s.notes, "hi");
  svc.setStepNotes(t.id, s.id, "");
  assert.ok(!("notes" in s));
});

// ---------------------------------------------------------------- repeat
test("next occurrence", () => {
  const cases = [["daily", "2026-11-16", "2026-11-17"], ["daily", "2026-11-10", "2026-11-17"],
    ["weekdays", "2026-11-20", "2026-11-23"], ["weekly", "2026-11-11", "2026-11-18"],
    ["monthly", "2026-10-31", "2026-11-30"], ["monthly", "2026-11-16", "2026-12-16"]];
  for (const [rule, anchor, want] of cases) assert.equal(dates.nextOccurrence(rule, anchor, TODAY), want, rule + anchor);
  assert.equal(dates.nextOccurrence("monthly", "2027-01-31", "2027-01-31"), "2027-02-28");
  assert.equal(dates.nextOccurrence("monthly", "2027-02-28", "2027-02-28"), "2027-03-28");
});

test("completing a repeating task plans a fresh copy; undo removes it", () => {
  const { svc } = setup();
  const t = svc.addTask("Water plants", TODAY);
  const s1 = svc.addStep(t.id, "Fill can"), s2 = svc.addStep(t.id, "Water");
  svc.setStepNotes(t.id, s1.id, "blue can");
  svc.setRepeat(t.id, "daily");
  svc.setCompletedOpen(t.id, true);
  svc.completeStep(t.id, s1.id);
  const c = svc.completeStep(t.id, s2.id);
  assert.equal(c.repeatDate, "2026-11-17");
  const copy = svc.data.tasks.find((x) => x.id !== t.id);
  assert.equal(copy.title, "Water plants");
  assert.equal(copy.repeat, "daily");
  assert.ok(!("completed_open" in copy));
  assert.deepEqual(stepsInOrder(copy).map((s) => [s.text, stepDone(s), s.notes || ""]),
    [["Fill can", false, "blue can"], ["Water", false, ""]]);
  svc.undo(c.token);
  assert.equal(svc.data.tasks.length, 1);
  const plain = svc.addTask("once", TODAY);
  svc.completeTask(plain.id);
  assert.equal(svc.data.tasks.length, 2);
});

// ---------------------------------------------------------------- tags
test("tags crud and task assignment", () => {
  const { svc } = setup();
  const g = svc.addTag("Errand");
  const h = svc.ensureTag("home");
  assert.equal(svc.ensureTag("ERRAND").id, g.id);
  assert.notEqual(g.color, h.color);
  const t = svc.addTask("t", TODAY, null, [g.id, h.id, "nope"]);
  assert.deepEqual(t.tags, [g.id, h.id]);
  const n = svc.addNote("n");
  svc.setNoteTags(n.id, [g.id]);
  svc.deleteTag(g.id);
  assert.deepEqual(t.tags, [h.id]);
  assert.ok(!("tags" in n));
  svc.setTaskTags(t.id, []);
  assert.ok(!("tags" in t));
});

// ---------------------------------------------------------------- progress
test("progress units, dropped steps and day complete", () => {
  const { svc, clock } = setup();
  clock.set(2026, 11, 15);
  const old = svc.addTask("old", "2026-11-15");
  const o1 = svc.addStep(old.id, "o1"); svc.addStep(old.id, "o2");
  svc.completeStep(old.id, o1.id);
  clock.set(2026, 11, 16);
  const plain = svc.addTask("plain", TODAY);
  const st = svc.addTask("steps", TODAY);
  const s1 = svc.addStep(st.id, "s1"); svc.addStep(st.id, "s2");
  let p = svc.progress();
  assert.deepEqual([p.done, p.remaining, p.total], [0, 4, 4]);
  svc.completeStep(st.id, s1.id);
  svc.completeTask(plain.id);
  p = svc.progress();
  assert.deepEqual([p.done, p.remaining, p.total], [2, 2, 4]);
  svc.completeTask(st.id);
  const c = svc.completeTask(old.id);
  assert.ok(c.dayComplete);
  assert.deepEqual(svc.data.settings.days_completed, [TODAY]);
  const r = svc.undo(c.token);
  assert.ok(r.dayCompleteRevoked);
  assert.deepEqual(svc.data.settings.days_completed, []);
});

// ---------------------------------------------------------------- history
test("history newest first, labels and totals", () => {
  const { svc, clock } = setup();
  const t = svc.addTask("t", TODAY);
  const a = svc.addStep(t.id, "a"), b = svc.addStep(t.id, "b");
  svc.completeStep(t.id, a.id);
  clock.advanceMin(5);
  svc.completeStep(t.id, b.id);   // completes the task in the same second
  const ev = history.events(svc.data);
  assert.deepEqual(ev.map((e) => [e.kind, e.text]), [["task", "t"], ["step", "b"], ["step", "a"]]);
  assert.equal(history.dayLabel(TODAY, TODAY), "Today");
  assert.equal(history.dayLabel("2026-11-15", TODAY), "Yesterday");
  assert.equal(history.dayLabel("2026-11-12", TODAY), "Thursday, November 12");
  assert.equal(history.dayLabel("2025-11-12", TODAY), "Wednesday, November 12, 2025");
  assert.equal(history.timeLabel("2026-11-16T09:05:00-08:00"), "9:05 AM");
  assert.equal(history.timeLabel("2026-11-16T00:30:00-08:00"), "12:30 AM");
  assert.equal(history.timeLabel("2026-11-16T13:00:00-08:00"), "1:00 PM");
  const tot = history.totals(svc.data, TODAY);
  assert.deepEqual(tot.map((x) => [x.label, x.tasks, x.steps]),
    [["This week", 1, 2], ["This month", 1, 2], ["This year", 1, 2], ["All time", 1, 2]]);
});

// ---------------------------------------------------------------- notes
test("note crud, order, search and empty drop", () => {
  const { svc, clock } = setup();
  const a = svc.addNote("Alpha\nbody");
  clock.advanceMin(1);
  const b = svc.addNote("Beta");
  assert.deepEqual(svc.notes().map((n) => n.id), [b.id, a.id]);
  svc.setNotePinned(a.id, true);
  assert.deepEqual(svc.notes().map((n) => n.id), [a.id, b.id]);
  const g = svc.addTag("trip");
  svc.setNoteTags(b.id, [g.id]);
  assert.deepEqual(svc.notes("TRIP").map((n) => n.id), [b.id]);
  assert.deepEqual(svc.notes("alpha body").map((n) => n.id), [a.id]);
  const e = svc.addNote("");
  assert.ok(svc.dropNoteIfEmpty(e.id));
  assert.ok(!svc.dropNoteIfEmpty(a.id));
  const c = svc.addNote("[ ] x");
  svc.toggleNoteCheck(c.id, 0);
  assert.equal(svc.note(c.id).body, "[x] x");
});

test("title, preview, counts", () => {
  const body = "**Trip** packing\n\n[x] Passport\n[ ] The *blue* jacket\n---\n- Booking: [site](https://x.y)";
  assert.equal(md.titleOf(body), "Trip packing");
  assert.equal(md.previewOf(body), "Passport  The blue jacket  Booking: site");
  assert.deepEqual(md.checklistCounts(body), [1, 2]);
});

test("blocks split checks from markdown; blank lines kept", () => {
  const b = md.blocks("Title\nLeave by **6:30**\nSecond line\n[ ] A\n  [x] B\n---\n- one", true);
  assert.deepEqual(b.map((x) => x.kind), ["title", "md", "check", "check", "md"]);
  assert.equal(b[1].markdown, "Leave by **6:30**  \nSecond line");
  assert.deepEqual([b[2].line, b[2].done, b[3].line, b[3].done, b[3].indent], [3, false, 4, true, 1]);
  assert.deepEqual(md.blocks("Just text\n[ ] x").map((x) => x.kind), ["md", "check"]);
  const nb = md.BLANK;
  assert.equal(md.toMarkdown(["One", "", "", "Two"]), `One  \n${nb}  \n${nb}  \nTwo`);
  assert.equal(md.toMarkdown(["- a", "", "Text"]), `- a\n\n${nb}  \nText`);
  assert.equal(md.toMarkdown(["- a", "Text"]), "- a\n\nText");
  const c = md.blocks("Title\n\nBody\n\n[ ] x\n\n\n", true);
  assert.deepEqual(c.map((x) => x.kind), ["title", "md", "check"]);
  assert.equal(c[1].markdown, `${nb}  \nBody  \n${nb}`);
  assert.equal(md.blocks("[ ] a\n\n[ ] b")[1].markdown, nb);
});

test("html rendering is safe", () => {
  assert.equal(md.inlineHtml("a **b** *c* <x>"), "a <b>b</b> <i>c</i> &lt;x&gt;");
  assert.match(md.inlineHtml("[site](https://x.y)"), /<a href="https:\/\/x.y"[^>]*>site<\/a>/);
  assert.ok(!md.inlineHtml("[bad](javascript:x)").includes("href"));
  assert.equal(md.linesHtml(["- a", "", "b"]), "<ul><li style=\"margin-left:0px\">a</li></ul><div class=\"blank\">\u00a0</div><div>b</div>");
  assert.ok(md.safeLink("https://example.com") && md.safeLink("mailto:a@b.c"));
  assert.ok(!md.safeLink("file:///C:/Windows") && !md.safeLink("javascript:alert(1)"));
});

test("toolbar transforms", () => {
  assert.deepEqual(md.wrap("make this bold", 5, 9, "**"), ["make **this** bold", 7, 11]);
  assert.deepEqual(md.wrap("make **this** bold", 7, 11, "**"), ["make this bold", 5, 9]);
  assert.deepEqual(md.wrap("ab", 1, 1, "*"), ["a**b", 2, 2]);
  assert.deepEqual(md.insertLink("see site now", 4, 8, "https://x.y"), ["see [site](https://x.y) now", 23, 23]);
  assert.equal(md.insertLink("go ", 3, 3, "https://x.y", "docs")[0], "go [docs](https://x.y)");
  assert.deepEqual(md.insertRule("abc", 3), ["abc\n---\n", 8, 8]);
  assert.equal(md.insertRule("a\nb", 2)[0], "a\n---\nb");
  const text = "one\ntwo\n  three";
  const [nw] = md.togglePrefix(text, 0, text.length, "bullet");
  assert.equal(nw, "- one\n- two\n  - three");
  assert.equal(md.togglePrefix(nw, 0, nw.length, "bullet")[0], text);
  assert.equal(md.togglePrefix("- one", 0, 0, "check")[0], "[ ] one");
  assert.equal(md.togglePrefix("a\nb\nc", 2, 3, "check")[0], "a\n[ ] b\nc");
});

test("enter continues lists and ends them on an empty item", () => {
  assert.deepEqual(md.continueList("- a", 3), { text: "- a\n- ", start: 6, end: 6 });
  assert.deepEqual(md.continueList("  [x] a", 7), { text: "  [x] a\n  [ ] ", start: 14, end: 14 });
  assert.deepEqual(md.continueList("- a\n- ", 6), { text: "- a\n", start: 4, end: 4 });
  assert.equal(md.continueList("plain", 5), null);
});

// ---------------------------------------------------------------- pasted lists
test("add from text: lines are tasks, indented lines are steps", () => {
  const { svc } = setup();
  const made = svc.addFromText("Groceries\n\tMilk\n  - Eggs\n- Call mom\n\n[ ] Pay rent", TODAY);
  assert.deepEqual(made.map((t) => t.title), ["Groceries", "Call mom", "Pay rent"]);
  assert.deepEqual(order(made[0]), ["Milk", "Eggs"]);
  assert.equal(made[0].planned_date, TODAY);
});

// ---------------------------------------------------------------- data file
test("unknown keys survive a load and save", () => {
  const { svc } = setup();
  const t = svc.addTask("t", TODAY);
  svc.addStep(t.id, "s");
  const raw = clone(svc.data);
  raw.future = { x: 1 };
  raw.tasks[0].pomodoro_off = true;
  raw.tasks[0].steps[0].mood = "good";
  raw.settings.window = { x: 1, y: 2, w: 3, h: 4 };
  raw.notes.push({ id: "n1", body: "hi", created_at: "2026-11-16T09:00:00-08:00", color: "blue" });
  const back = clone(fromJson(clone(raw)));
  assert.deepEqual(back.future, { x: 1 });
  assert.equal(back.tasks[0].pomodoro_off, true);
  assert.equal(back.tasks[0].steps[0].mood, "good");
  assert.deepEqual(back.settings.window, { x: 1, y: 2, w: 3, h: 4 });
  assert.equal(back.notes[0].color, "blue");
  assert.equal(back.notes[0].updated_at, "2026-11-16T09:00:00-08:00");
});

test("bad data is refused; orphans repaired", () => {
  assert.throws(() => fromJson([]));
  assert.throws(() => fromJson({ tasks: [{ id: 1 }] }));
  assert.throws(() => fromJson({ schema_version: 2 }), SchemaTooNewError);
  const d = fromJson({ lists: [], tasks: [{ id: "t", list_id: "gone", title: "x", created_at: "2026-11-16T09:00:00-08:00" }] });
  assert.equal(d.tasks[0].list_id, d.lists[0].id);
  assert.deepEqual(d.notes, []);
});

test("store: daily copies, recovery, newer data refused", () => {
  const mem = new MemoryStorage();
  let day = "2026-11-16";
  const store = new Store(mem, () => day);
  const first = store.load();
  assert.ok(first.isNew);
  store.save(first.data);
  assert.equal(store.backups().length, 0);
  store.save(first.data);
  assert.equal(store.backups().length, 1);   // today's copy taken before the second save
  for (let i = 0; i < 20; i++) { day = dates.addDays("2026-11-17", i); store.save(first.data); }
  assert.equal(store.backups().length, 14);
  mem.setItem(KEY, "{broken");
  const rec = store.load();
  assert.match(rec.notice, /restored/);
  mem.setItem(KEY, JSON.stringify({ schema_version: 9 }));
  const s2 = new Store(mem, () => day);
  assert.throws(() => s2.load(), SchemaTooNewError);
  s2.save(newData());
  assert.equal(JSON.parse(mem.getItem(KEY)).schema_version, 9);   // never overwritten
  assert.throws(() => parseImport("nope"), /isn't StepTask data/);
  assert.throws(() => parseImport("{}"), /isn't StepTask data/);
  assert.throws(() => parseImport("[1,2]"), /isn't StepTask data/);
  assert.ok(BACKUP_PREFIX);
});
