// The app's state, outside the components: data + service, saving, navigation, toasts and
// celebrations. Components read `app` and call its methods; any change re-renders the tree
// (small data, so a full re-render is cheap and keeps everything in step).
import { Service } from "./core/service.js";
import { Store, parseImport } from "./core/store.js";
import { dateLabel } from "./core/dates.js";

export const TABS = ["myday", "upcoming", "lists", "notes"];
export const ICON_SCREENS = ["history", "settings"];

const ENCOURAGEMENTS = ["Nice.", "One down.", "That's momentum.", "Done.", "Good move.",
  "Keep rolling.", "Look at you go.", "Another one.", "Smooth.", "On a roll."];
const TASK_DONE = ["Task done. Nice work.", "Finished. That counts.", "All steps done.",
  "That one's wrapped up.", "Done and dusted."];

function pick(pool, last) {
  const choices = pool.filter((p) => p !== last);
  return choices[Math.floor(Math.random() * choices.length)] || pool[0];
}

class App {
  constructor() {
    this.listeners = new Set();
    this.store = new Store();
    this.notice = null;
    this.welcome = false;
    this.fatal = null;
    try {
      const r = this.store.load();
      this.svc = new Service(r.data);
      this.notice = r.notice;
      this.welcome = r.isNew && !r.notice;
    } catch (e) {
      this.fatal = e.message;   // data from a newer version: show it, never overwrite it
      this.svc = new Service({ schema_version: 1, settings: { days_completed: [], day_progress: {} }, lists: [{ id: "x", name: "Tasks", order: 0 }], tasks: [], tags: [], notes: [] });
    }
    this.route = { name: "myday", params: {} };
    this.currentListId = null;
    this.drafts = new Map();        // half-typed text per screen/card (memory only)
    this.toastState = null;
    this.overlay = null;            // {kind: "day", tasks, steps} or {kind: "taskDone", ...}
    this.fx = null;                 // set by the effects layer: {confetti(rect, big), burst()}
    this._lastPhrase = null;
    this._saveTimer = null;
    this._flushers = new Set();     // editors with unsaved text (flushed before saving / leaving)
    this.updateReady = false;
    this.leaving = new Map();       // task id -> time: just finished, still shown while it fades out
  }

  /** Tasks for a view, plus any that just finished there (kept a moment so they can fade out). */
  withLeaving(tasks, belongs) {
    const now = Date.now();
    const extra = [];
    for (const [id, until] of this.leaving) {
      if (until < now) { this.leaving.delete(id); continue; }
      const t = this.svc.task(id);
      if (t && t.completed_at && !tasks.includes(t) && belongs(t)) extra.push(t);
    }
    if (!extra.length) return tasks;
    return [...tasks, ...extra].sort((a, b) => a.order - b.order || (a.created_at < b.created_at ? -1 : 1));
  }

  // ---------------------------------------------------------------- change + save
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  refresh() { for (const fn of this.listeners) fn(); }

  /** Run a change through the service, then re-render and save soon. */
  mutate(fn) {
    let out;
    try { out = fn(this.svc); } catch (e) { console.warn(e); return undefined; }
    if (this.welcome && this.svc.data.tasks.length) this.welcome = false;
    this.scheduleSave();
    this.refresh();
    return out;
  }

  scheduleSave() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this.save(), 300);
  }

  save() {
    clearTimeout(this._saveTimer);
    if (this.fatal) return;
    try {
      this.svc.progress();   // keeps day_progress current, as the desktop does on refresh
      this.store.save(this.svc.data);
    } catch (e) {
      this.notice = "StepTask couldn't save on this device (storage may be full). Export your data from Settings to keep a copy.";
      this.refresh();
    }
  }

  addFlusher(fn) { this._flushers.add(fn); return () => this._flushers.delete(fn); }
  flushEdits() { for (const f of [...this._flushers]) f(); }

  // ---------------------------------------------------------------- navigation
  go(name, params = {}) {
    this.flushEdits();
    const page = !TABS.includes(name);
    const state = { name, params };
    if (page) history.pushState(state, "");
    else history.replaceState(state, "");
    this.route = state;
    this.refresh();
  }
  back() {
    this.flushEdits();
    if (history.state && !TABS.includes(history.state.name) && history.length > 1) history.back();
    else this.go("myday");
  }
  onPop(state) {
    this.flushEdits();
    this.route = state && state.name ? state : { name: "myday", params: {} };
    this.refresh();
  }

  // ---------------------------------------------------------------- toasts, celebrations
  toast(msg, token = "") {
    this.toastState = { msg, token, id: Date.now() + Math.random() };
    this.refresh();
  }
  dismissToast() { this.toastState = null; this.refresh(); }
  undo(token) {
    const r = this.mutate((s) => s.undo(token));
    if (r && r.ok) {
      this.overlay = null;   // "Task complete" / "Day complete" no longer true
      this.toast("Undone");
    }
  }

  completeStep(taskId, stepId, el) {
    const rect = cardRect(el);
    const at = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;   // before the row goes
    const c = this.mutate((s) => s.completeStep(taskId, stepId));
    if (c) this.celebrate(c, rect, at);
    return c;
  }
  completeTask(taskId, el) {
    const rect = cardRect(el);
    const at = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    const c = this.mutate((s) => s.completeTask(taskId));
    if (c) this.celebrate(c, rect, at);
    return c;
  }

  celebrate(c, rect, at) {
    if (c.taskCompleted) {
      this.leaving.set(c.taskId, Date.now() + 450);
      setTimeout(() => this.refresh(), 470);
    }
    const settings = this.svc.data.settings;
    const effects = settings.effects;
    let msg = pick(c.taskCompleted ? TASK_DONE : ENCOURAGEMENTS, this._lastPhrase);
    this._lastPhrase = msg;
    if (c.allClearAgain) msg = "All clear again.";
    if (c.repeatDate) msg += " Next one: " + dateLabel(c.repeatDate, this.svc.today()) + ".";
    if (c.dayComplete) {
      if (this.fx && effects === "full") this.fx.dayConfetti();
      this.overlay = { kind: "day", tasks: c.tasksToday, steps: c.stepsToday };
      sound(settings, "day");
    } else if (c.taskCompleted) {
      if (this.fx && effects === "full") this.fx.confetti(rect, c.firstTaskToday);
      sound(settings, "task");
    } else {
      if (this.fx && effects === "full" && at) this.fx.pop(at);
      sound(settings, "step", c.stepIndex);
    }
    if (navigator.vibrate && effects !== "off") try { navigator.vibrate(c.taskCompleted ? [12, 40, 18] : 10); } catch { /* not allowed */ }
    this.toast(msg, c.token);
  }

  // ---------------------------------------------------------------- data in / out
  exportText() { return JSON.stringify(this.svc.data, null, 2); }
  importText(text) {
    const data = parseImport(text);   // throws with a friendly message
    this.flushEdits();
    this.save();
    // What was here stays as a copy (Settings > Data can bring it back).
    try { this.store.storage.setItem("steptask.before-import", this.exportText()); } catch { /* full */ }
    this.svc = new Service(data);
    this.welcome = false;
    this.store.save(data);
    this.refresh();
    return data;
  }
}

function cardRect(el) {
  const card = el && el.closest ? el.closest(".card, .trow, .complete-bar, .page") : null;
  const r = (card || el)?.getBoundingClientRect?.();
  return r ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
}

// ------------------------------------------------------------------ soft sounds (Web Audio)
let audio = null;
function sound(settings, kind, index = 0) {
  if (!settings.sound || settings.effects === "off") return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const notes = kind === "day" ? [523.25, 659.25, 783.99, 1046.5] : kind === "task" ? [587.33, 880] : [[659.25, 698.46, 783.99, 880][index % 4]];
    const vol = Math.max(0, Math.min(1, Number(settings.volume ?? 0.7))) * 0.16;
    notes.forEach((f, i) => {
      const t = audio.currentTime + i * 0.09;
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      o.connect(g).connect(audio.destination);
      o.start(t); o.stop(t + 0.5);
    });
  } catch { /* no audio here */ }
}

export const app = new App();
window.addEventListener("popstate", (e) => app.onPop(e.state));
// Save before the page goes away (closing the app, switching apps on a phone).
const flush = () => { app.flushEdits(); app.save(); };
window.addEventListener("pagehide", flush);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });
// Another tab changed the data: take it (only when nothing here is unsaved).
window.addEventListener("storage", (e) => {
  if (e.key === "steptask.inbox") app.refresh();
});
