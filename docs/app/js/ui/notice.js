// One notice at a time under the screen header: data problems first, then a list waiting
// from the phone page (QR code), then the install tip, then "new version ready".
import { html, useState, useEffect } from "./h.js";
import { app } from "../app.js";
import { IconButton } from "./common.js";

const INBOX = "steptask.inbox";
const TIP = "steptask.hint.install";

export function readInbox() {
  try { const v = JSON.parse(localStorage.getItem(INBOX) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}

export function takeInbox() {
  const items = readInbox();
  localStorage.removeItem(INBOX);
  let n = 0;
  app.mutate((s) => {
    for (const item of items) n += s.addFromText(item.text || "", s.today()).length;
  });
  app.toast(`Added ${n} ${n === 1 ? "task" : "tasks"} to My Day`);
}

const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

let installEvent = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvent = e; app.refresh(); });
window.addEventListener("appinstalled", () => { installEvent = null; localStorage.setItem(TIP, "done"); app.refresh(); });
export const canInstall = () => installEvent !== null;
export async function install() {
  if (!installEvent) return;
  installEvent.prompt();
  try { await installEvent.userChoice; } catch { /* closed */ }
  installEvent = null;
  app.refresh();
}

function reloadNew() {
  app.flushEdits();
  app.save();
  const sw = navigator.serviceWorker;
  if (!sw) return location.reload();
  sw.addEventListener("controllerchange", () => location.reload(), { once: true });
  sw.getRegistration().then((r) => { if (r && r.waiting) r.waiting.postMessage("skipWaiting"); else location.reload(); });
}

export function Notice() {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((x) => x + 1);
    window.addEventListener("storage", f);
    return () => window.removeEventListener("storage", f);
  }, []);
  const close = (fn) => html`<${IconButton} icon="close" label="Dismiss" cls="sm muted" onClick=${fn} />`;

  if (app.fatal) return html`<div class="notice" role="alert"><div class="msg">${app.fatal} Update the page (or reinstall the app) to open it. Nothing here was changed.</div></div>`;
  if (app.notice) return html`<div class="notice" role="alert"><div class="msg">${app.notice}</div>${close(() => { app.notice = null; app.refresh(); })}</div>`;
  const inbox = readInbox();
  if (inbox.length) {
    const n = inbox.reduce((a, i) => a + (i.count || 0), 0);
    return html`<div class="notice"><div class="msg">${n ? `${n} ${n === 1 ? "task" : "tasks"}` : "A list"} from your QR code ${n === 1 ? "is" : "are"} ready to add.</div>
      <button type="button" class="btn primary" onClick=${takeInbox}>Add</button>
      ${close(() => { localStorage.removeItem(INBOX); app.refresh(); })}</div>`;
  }
  if (app.updateReady) return html`<div class="notice"><div class="msg">A new version of StepTask is ready.</div>
    <button type="button" class="btn primary" onClick=${reloadNew}>Reload</button></div>`;
  if (!standalone() && localStorage.getItem(TIP) !== "done" && app.svc.data.tasks.length > 0) {
    const dismiss = () => { localStorage.setItem(TIP, "done"); app.refresh(); };
    if (installEvent) return html`<div class="notice"><div class="msg">Install StepTask on this device: it opens like an app and keeps your tasks safe offline.</div>
      <button type="button" class="btn primary" onClick=${install}>Install</button>${close(dismiss)}</div>`;
    if (isIos()) return html`<div class="notice"><div class="msg">Add StepTask to your Home Screen so it opens like an app and iOS keeps your tasks: tap Share, then “Add to Home Screen”.</div>${close(dismiss)}</div>`;
  }
  return null;
}
