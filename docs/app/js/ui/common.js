// Small shared pieces: icons, buttons, check circle, step ring, menus, dialogs, text boxes.
import { html, useState, useEffect, useLayoutEffect, useRef } from "./h.js";
import { app } from "../app.js";

// Fluent UI System Icons (MIT), the same subset font the desktop bundles (StepTaskIcons.ttf).
// Codepoints from app/qml/theme/Theme.qml.
const GLYPHS = {
  back: "", next: "", play: "", more: "", settings: "", print: "",
  add: "", list: "", menu: "", sun: "", calendar: "", check: "",
  chevron: "", chevronR: "", close: "", delete: "", edit: "", grip: "",
  history: "", search: "", pin: "", pinOff: "", bold: "", italic: "",
  link: "", rule: "", bullets: "", checkbox: "", phone: "", timer: "",
};

export function Icon({ name, size, cls = "" }) {
  return html`<span class=${"i " + cls} aria-hidden="true" style=${size ? `font-size:${size}px` : ""}>${GLYPHS[name] || "?"}</span>`;
}

export function IconButton({ icon, label, onClick, cls = "", size, disabled }) {
  return html`<button type="button" class=${"ib " + cls} title=${label} aria-label=${label} disabled=${disabled}
    onClick=${onClick}><${Icon} name=${icon} size=${size} /></button>`;
}

/** Round check. `done` shows it ticked; clicking calls onToggle(newDone, element). */
export function CheckCircle({ done, onToggle, small, label, allowUncheck = false }) {
  const [pop, setPop] = useState(false);
  const ref = useRef();
  const click = (e) => {
    e.stopPropagation();
    if (done && !allowUncheck) return;
    if (!done) { setPop(true); setTimeout(() => setPop(false), 400); }
    onToggle && onToggle(!done, ref.current);
  };
  return html`<button type="button" ref=${ref} role="checkbox" aria-checked=${done ? "true" : "false"}
    aria-label=${label || (done ? "Mark not done" : "Mark done")}
    class=${"check" + (done ? " on" : "") + (small ? " small" : "") + (pop ? " pop" : "")}
    onPointerDown=${(e) => e.stopPropagation()} onClick=${click}><${Icon} name="check" /></button>`;
}

/** The X that takes a step's circle's place while it is being edited: deletes it. */
export function DeleteDot({ onDelete }) {
  return html`<button type="button" class="check x" aria-label="Delete step" title="Delete step"
    onPointerDown=${(e) => { e.preventDefault(); e.stopPropagation(); }} onMouseDown=${(e) => e.preventDefault()}
    onClick=${(e) => { e.stopPropagation(); onDelete(); }}><${Icon} name="close" /></button>`;
}

/** Progress ring: one segment per step, clockwise from 12 o'clock; done = green. */
export function StepRing({ total, done, size = 22, width = 3, all = false }) {
  const n = Math.max(1, total), r = (size - width) / 2, c = size / 2;
  const gap = n > 1 ? Math.min(0.5, 2.4 / n) : 0;   // radians between segments
  const seg = (2 * Math.PI) / n;
  const arcs = [];
  for (let i = 0; i < n; i++) {
    const a0 = i * seg + gap / 2 - Math.PI / 2, a1 = (i + 1) * seg - gap / 2 - Math.PI / 2;
    const green = all || i < done;
    const color = green ? "var(--ring-green)" : "var(--track)";
    if (n === 1) {
      arcs.push(html`<circle cx=${c} cy=${c} r=${r} fill="none" stroke=${color} stroke-width=${width} />`);
    } else {
      const x0 = c + r * Math.cos(a0), y0 = c + r * Math.sin(a0), x1 = c + r * Math.cos(a1), y1 = c + r * Math.sin(a1);
      const large = a1 - a0 > Math.PI ? 1 : 0;
      arcs.push(html`<path d=${`M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}`} fill="none" stroke=${color}
        stroke-width=${width} stroke-linecap="butt" />`);
    }
  }
  return html`<svg class="ring" width=${size} height=${size} viewBox=${`0 0 ${size} ${size}`} aria-hidden="true">${arcs}</svg>`;
}

export function AllClear({ title = "All clear", action, onAction, children }) {
  return html`<div class="empty">
    <div class="halo"><${StepRing} total=${3} done=${3} size=${60} width=${6} /></div>
    <h2>${title}</h2>
    ${children}
    ${action && html`<button type="button" class="btn flat" onClick=${onAction}>${action}</button>`}
  </div>`;
}

export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function TagDots({ tags }) {
  if (!tags.length) return null;
  return html`<span class="dots">${tags.map((g) => html`<span class="dot" style=${`background:${g.color}`} title=${"#" + g.name}></span>`)}</span>`;
}

// ------------------------------------------------------------------ text boxes
/** A textarea that grows with its text (no inner scrolling, nothing cut off). */
export function AutoText({ value, onInput, inputRef, cls = "inline", rows = 1, ...rest }) {
  const own = useRef();
  const ref = inputRef || own;
  const fit = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + 2 + "px";
  };
  useLayoutEffect(fit, [value]);
  return html`<textarea ref=${ref} class=${cls} rows=${rows} value=${value}
    onInput=${(e) => { onInput && onInput(e); fit(); }} ...${rest}></textarea>`;
}

/** In-place editing for a task title or a step: Enter or leaving saves; Esc cancels.
 *  deleteWhenEmptied: Enter on an emptied field deletes (leaving it emptied cancels). */
export function InlineEdit({ text, onCommit, onCancel, onDelete, deleteWhenEmptied, draftKey, placeholder }) {
  const initial = (draftKey && app.drafts.get(draftKey)) ?? text;
  const [value, setValue] = useState(initial);
  const ref = useRef();
  const done = useRef(false);
  const latest = useRef(value);
  latest.current = value;
  const finish = (how) => {
    if (done.current) return;
    done.current = true;
    if (draftKey) app.drafts.delete(draftKey);
    const v = latest.current.replace(/\n/g, " ").trim();
    if (how === "cancel") return onCancel && onCancel();
    if (!v) return how === "enter" && deleteWhenEmptied && onDelete ? onDelete() : onCancel && onCancel();
    if (v !== text) onCommit(v); else onCancel && onCancel();
  };
  useEffect(() => {
    const el = ref.current;
    if (el) { el.focus(); const n = el.value.length; el.setSelectionRange(n, n); }
    // Leaving the screen (tab switch) keeps the half-typed words; closing the app saves them.
    const stop = app.addFlusher(() => finish("blur"));
    return () => { stop(); if (!done.current && draftKey) app.drafts.set(draftKey, latest.current); };
  }, []);
  return html`<${AutoText} inputRef=${ref} value=${value} placeholder=${placeholder}
    enterkeyhint="done"
    onInput=${(e) => setValue(e.target.value)}
    onClick=${(e) => e.stopPropagation()}
    onPointerDown=${(e) => e.stopPropagation()}
    onKeyDown=${(e) => {
      e.stopPropagation();
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); finish("enter"); }
      else if (e.key === "Escape") { e.preventDefault(); finish("cancel"); }
    }}
    onBlur=${() => finish("blur")} />`;
}

// ------------------------------------------------------------------ menus and dialogs (one at a time)
let layer = { menu: null, dialog: null };
const layerListeners = new Set();
function setLayer(next) { layer = { ...layer, ...next }; for (const f of layerListeners) f(layer); }

/** items: [{label, icon, onClick, danger}] | "sep" | {header} */
export function openMenu(anchor, items) {
  const r = anchor.getBoundingClientRect();
  setLayer({ menu: { items, rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom } } });
}
export function closeMenu() { setLayer({ menu: null }); }

/** {title, text, body (vnode), actions: [{label, primary, onClick}]} -- onClick returning false keeps it open. */
export function openDialog(d) { setLayer({ dialog: d }); }
export function closeDialog() { setLayer({ dialog: null }); }

export function confirm({ title, text, ok = "Delete", onOk }) {
  openDialog({ title, text, actions: [{ label: "Cancel" }, { label: ok, primary: true, onClick: onOk }] });
}

/** Ask for a line of text. */
export function prompt({ title, value = "", placeholder = "", ok = "Save", onOk }) {
  const ref = { current: value };
  openDialog({
    title,
    body: html`<${PromptField} init=${value} placeholder=${placeholder} onChange=${(v) => { ref.current = v; }}
      onEnter=${() => { if (ref.current.trim()) { closeDialog(); onOk(ref.current.trim()); } }} />`,
    actions: [{ label: "Cancel" }, { label: ok, primary: true, onClick: () => { if (!ref.current.trim()) return false; onOk(ref.current.trim()); } }],
  });
}
function PromptField({ init, placeholder, onChange, onEnter }) {
  const [v, setV] = useState(init);
  const ref = useRef();
  useEffect(() => { ref.current && (ref.current.focus(), ref.current.select()); }, []);
  return html`<input ref=${ref} class="field" value=${v} placeholder=${placeholder} enterkeyhint="done"
    onInput=${(e) => { setV(e.target.value); onChange(e.target.value); }}
    onKeyDown=${(e) => { if (e.key === "Enter") { e.preventDefault(); onEnter(); } }} />`;
}

export function Layer() {
  const [st, setSt] = useState(layer);
  useEffect(() => { layerListeners.add(setSt); return () => layerListeners.delete(setSt); }, []);
  useEffect(() => {
    if (!st.menu && !st.dialog) return;
    const key = (e) => { if (e.key === "Escape") { e.stopPropagation(); st.dialog ? closeDialog() : closeMenu(); } };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [st.menu, st.dialog]);
  return html`${st.menu && html`<${MenuView} m=${st.menu} />`}${st.dialog && html`<${DialogView} d=${st.dialog} />`}`;
}

function MenuView({ m }) {
  const ref = useRef();
  const [pos, setPos] = useState({ left: -9999, top: -9999 });
  useLayoutEffect(() => {
    const el = ref.current, w = el.offsetWidth, h = el.offsetHeight;
    const vw = window.innerWidth, vh = window.innerHeight;
    let left = Math.min(m.rect.right - w, vw - w - 8);
    left = Math.max(8, left);
    let top = m.rect.bottom + 4;
    if (top + h > vh - 8) top = Math.max(8, m.rect.top - h - 4);
    setPos({ left, top });
  }, [m]);
  return html`<div class="scrim clear" onClick=${closeMenu} onContextMenu=${(e) => { e.preventDefault(); closeMenu(); }}></div>
    <div class="menu" role="menu" ref=${ref} style=${`left:${pos.left}px;top:${pos.top}px`}>
      ${m.items.filter(Boolean).map((it) => it === "sep" ? html`<div class="sep"></div>`
        : it.header ? html`<div class="label">${it.header}</div>`
        : html`<button type="button" role="menuitem" onClick=${() => { closeMenu(); it.onClick && it.onClick(); }}>
            ${it.icon ? html`<${Icon} name=${it.icon} />` : it.dot ? html`<span class="dot" style=${`background:${it.dot};margin:0 5px`}></span>` : null}
            <span>${it.label}</span></button>`)}
    </div>`;
}

function DialogView({ d }) {
  return html`<div class="scrim" onClick=${closeDialog}></div>
    <div class="dialog" role="dialog" aria-modal="true" aria-label=${d.title}>
      ${d.title && html`<h3>${d.title}</h3>`}
      ${d.text && html`<p>${d.text}</p>`}
      ${d.body}
      <div class="actions">
        ${(d.actions || [{ label: "Close" }]).map((a) => html`<button type="button" class=${"btn" + (a.primary ? " primary" : "")}
          onClick=${() => { if (a.onClick && a.onClick() === false) return; closeDialog(); }}>${a.label}</button>`)}
      </div>
    </div>`;
}

/** A button with the browser's own date picker laid over it (a tap on it opens the picker
 *  everywhere, phones included). onPick(iso). */
export function DateButton({ onPick, label = "Pick a date", children, cls = "round" }) {
  return html`<label class=${cls} title=${label} style="position:relative;overflow:hidden;cursor:pointer">
    ${children}
    <input type="date" aria-label=${label} value=""
      style="position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer;font-size:16px"
      onClick=${(e) => { try { e.currentTarget.showPicker(); } catch { /* opens by itself */ } }}
      onChange=${(e) => { const v = e.currentTarget.value; e.currentTarget.value = ""; if (v) onPick(v); }} />
  </label>`;
}

/** Pick a date in a small dialog (from menus). onPick(iso). */
export function pickDate(onPick, value = "") {
  const ref = { current: value || app.svc.today() };
  openDialog({
    title: "Pick a date",
    body: html`<input type="date" class="field" style="width:100%;font-size:16px" value=${ref.current}
      onInput=${(e) => { ref.current = e.currentTarget.value; }} />`,
    actions: [{ label: "Cancel" }, { label: "OK", primary: true, onClick: () => { if (ref.current) onPick(ref.current); } }],
  });
}

/** History and Settings, at the right of each tab screen's header. */
export function HeadIcons() {
  return html`<${IconButton} icon="history" label="History" onClick=${() => app.go("history")} />
    <${IconButton} icon="settings" label="Settings" onClick=${() => app.go("settings")} />`;
}

/** Call inside a tap, before showing a text box that focuses itself a moment later. iOS opens
 *  the keyboard only for focus given during the tap; this focuses a hidden box now, and the
 *  real one takes the keyboard over when it appears. */
export function keepKeyboard() {
  let p = document.getElementById("kbd-proxy");
  if (!p) {
    p = document.createElement("input");
    p.id = "kbd-proxy";
    p.setAttribute("aria-hidden", "true");
    p.tabIndex = -1;
    p.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;border:0;padding:0;pointer-events:none";
    document.body.appendChild(p);
  }
  try { p.focus({ preventScroll: true }); } catch { p.focus(); }
}
