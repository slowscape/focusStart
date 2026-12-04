// StepTask web app: the root (screens, tab bar, toast, celebrations) and start-up.
import { html, render, useState, useEffect, useRef } from "./ui/h.js";
import { app, TABS } from "./app.js";
import { Icon, Layer } from "./ui/common.js";
import { MyDay, Upcoming, Lists } from "./ui/screens.js";
import { TaskEditor, TaskDoneView } from "./ui/editor.js";
import { Notes, NoteEditor, newNote } from "./ui/notes.js";
import { History } from "./ui/history.js";
import { Settings } from "./ui/settings.js";
import { Effects, DayComplete } from "./ui/effects.js";

const TAB_INFO = { myday: ["My Day", "sun"], upcoming: ["Upcoming", "calendar"], lists: ["Lists", "list"], notes: ["Notes", "edit"] };

// ------------------------------------------------------------------ theme
const dark = matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  const s = app.svc.data.settings;
  const isDark = s.appearance === "dark" || (s.appearance === "system" && dark.matches);
  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.classList.toggle("still", s.effects === "off");
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.setAttribute("content", isDark ? "#202020" : "#f3f3f3");
}
dark.addEventListener("change", () => app.refresh());

function Toast() {
  const t = app.toastState;
  const [hover, setHover] = useState(false);
  const [bottom, setBottom] = useState(80);
  const timer = useRef(0);
  useEffect(() => {
    if (!t) return;
    const b = document.querySelector(".app > .screen .bottom, .app > .screen .complete-bar");
    const tabs = document.querySelector(".tabs");
    setBottom((b ? b.offsetHeight : 0) + (tabs ? tabs.offsetHeight : 0) + 8);
  }, [t && t.id]);
  useEffect(() => {
    if (!t || hover) return;
    timer.current = setTimeout(() => app.dismissToast(), 3000);
    return () => clearTimeout(timer.current);
  }, [t && t.id, hover]);
  if (!t) return null;
  return html`<div class="toast" role="status" style=${`bottom:${bottom}px`}
      onMouseEnter=${() => setHover(true)} onMouseLeave=${() => setHover(false)} onClick=${() => app.dismissToast()}>
    <div class="msg">${t.msg}</div>
    ${t.token && html`<button type="button" class="btn flat" onClick=${(e) => { e.stopPropagation(); app.dismissToast(); app.undo(t.token); }}>Undo</button>`}
  </div>`;
}

function Screen({ route }) {
  const p = route.params || {};
  switch (route.name) {
    case "upcoming": return html`<${Upcoming} />`;
    case "lists": return html`<${Lists} />`;
    case "notes": return html`<${Notes} />`;
    case "history": return html`<${History} />`;
    case "settings": return html`<${Settings} />`;
    case "task": return html`<${TaskEditor} key=${p.id} id=${p.id} />`;
    case "note": return html`<${NoteEditor} key=${p.id} id=${p.id} edit=${p.edit} />`;
    default: return html`<${MyDay} />`;
  }
}

function Root() {
  const [, force] = useState(0);
  useEffect(() => app.subscribe(() => force((n) => n + 1)), []);
  applyTheme();
  const route = app.route;
  const onTab = TABS.includes(route.name);
  useEffect(() => {
    const key = (e) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape" && !onTab && !document.querySelector(".dialog, .menu, .overlay")) {
        const a = document.activeElement;
        if (a && (a.tagName === "TEXTAREA" || a.tagName === "INPUT")) return;
        e.preventDefault(); app.back();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n" && (route.name === "notes" || route.name === "note")) { e.preventDefault(); newNote(); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [route.name, onTab]);
  const ov = app.overlay;
  const closeOverlay = () => { app.overlay = null; app.refresh(); };
  return html`<div class="app">
    <${Screen} key=${route.name === "task" || route.name === "note" ? route.name + (route.params || {}).id : route.name} route=${route} />
    ${onTab && html`<nav class="tabs" aria-label="Screens">
      ${TABS.map((name) => html`<button type="button" class=${"tab" + (route.name === name ? " on" : "")} aria-current=${route.name === name ? "page" : null}
          onClick=${() => app.go(name)}><${Icon} name=${TAB_INFO[name][1]} /><span>${TAB_INFO[name][0]}</span></button>`)}
    </nav>`}
    <${Toast} />
    <${Effects} />
    ${ov && ov.kind === "day" && html`<${DayComplete} tasks=${ov.tasks} steps=${ov.steps} onClose=${closeOverlay} />`}
    ${ov && ov.kind === "taskDone" && html`<${TaskDoneView} taskId=${ov.taskId} onClose=${closeOverlay} />`}
    <${Layer} />
  </div>`;
}

// ------------------------------------------------------------------ start
if (history.state && history.state.name) app.route = history.state;
else history.replaceState(app.route, "");
const rootEl = document.getElementById("root");
rootEl.textContent = "";          // the "Loading…" line
render(html`<${Root} />`, rootEl);
if (!app.fatal) app.save();          // writes a fresh file on first run

// Ask the browser to keep the data (granted for installed apps; harmless otherwise).
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// Offline: the service worker keeps the app's files. A new version waits until reload.
// (Not on this computer's own test server unless ?sw is added: cached files get in the way there.)
const local = ["localhost", "127.0.0.1"].includes(location.hostname) && !location.search.includes("sw");
if ("serviceWorker" in navigator && location.protocol !== "file:" && !local) {
  navigator.serviceWorker.register("sw.js").then((reg) => {
    const watch = (w) => w && w.addEventListener("statechange", () => {
      if (w.state === "installed" && navigator.serviceWorker.controller) { app.updateReady = true; app.refresh(); }
    });
    watch(reg.installing);
    reg.addEventListener("updatefound", () => watch(reg.installing));
  }).catch(() => {});
}
