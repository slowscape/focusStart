// Notes in markdown: the reading view, the formatting toolbar, the editing box, and the
// task/step notes area (tap to edit, as on the desktop: no Edit button).
import { html, useState, useRef, useEffect } from "./h.js";
import { app } from "../app.js";
import { Icon, CheckCircle, AutoText, openDialog, closeDialog, keepKeyboard } from "./common.js";
import * as md from "../core/notes.js";

/** Reading view. onCheck(line) ticks a checkbox line; onTapText() = a plain tap on the text. */
export function MarkdownView({ body, titleFirst = false, onCheck, onTapText }) {
  const blocks = md.blocks(body || "", titleFirst);
  const tap = (e) => {
    if (!onTapText) return;
    if (e.target.closest("a, .check")) return;
    const sel = window.getSelection && String(window.getSelection());
    if (sel) return;                         // they were selecting text to copy
    onTapText();
  };
  return html`<div class="md" onClick=${tap}>
    ${blocks.map((b, i) => b.kind === "title" ? html`<div class="title" key=${i}>${b.text}</div>`
      : b.kind === "check" ? html`<div class=${"ck" + (b.done ? " done" : "")} key=${i} style=${`margin-left:${b.indent * 16}px`}>
          <${CheckCircle} done=${b.done} small allowUncheck onToggle=${() => onCheck && onCheck(b.line)} label=${b.done ? "Untick" : "Tick"} />
          <div class="txt" dangerouslySetInnerHTML=${{ __html: md.inlineHtml(b.markdown) }}></div></div>`
      : html`<div key=${i} dangerouslySetInnerHTML=${{ __html: md.linesHtml(b.lines) }}></div>`)}
  </div>`;
}

/** Formatting bar for a textarea (ref). The buttons don't take focus, so the selection stays. */
export function Toolbar({ target, onChange }) {
  const apply = (r) => {
    const el = target.current;
    if (!el || !r) return;
    const [text, s, e] = Array.isArray(r) ? r : [r.text, r.start, r.end];
    el.value = text;
    onChange(text);
    el.focus();
    el.setSelectionRange(s, e);
  };
  const sel = () => { const el = target.current; return [el.value, el.selectionStart, el.selectionEnd]; };
  const btn = (icon, label, fn) => html`<button type="button" title=${label} aria-label=${label}
      onPointerDown=${(e) => e.preventDefault()} onMouseDown=${(e) => e.preventDefault()} onClick=${fn}><${Icon} name=${icon} /></button>`;
  const link = () => {
    const [text, s, e] = sel();
    const selected = text.slice(s, e);
    const st = { url: "https://", label: "" };
    openDialog({
      title: "Add a link",
      body: html`<div style="display:flex;flex-direction:column;gap:8px">
        ${!selected && html`<input class="field" placeholder="Text to show" onInput=${(ev) => { st.label = ev.target.value; }} />`}
        <input class="field" type="url" value="https://" autofocus onInput=${(ev) => { st.url = ev.target.value; }}
          onKeyDown=${(ev) => { if (ev.key === "Enter") { ev.preventDefault(); closeDialog(); add(); } }} /></div>`,
      actions: [{ label: "Cancel", onClick: () => { target.current && target.current.focus(); } }, { label: "Add", primary: true, onClick: () => add() }],
    });
    function add() {
      const url = st.url.trim();
      if (!url || url === "https://") return;
      apply(md.insertLink(text, s, e, url, st.label));
    }
  };
  return html`<div class="toolbar" role="toolbar" aria-label="Formatting">
    ${btn("bold", "Bold", () => apply(md.wrap(...sel(), "**")))}
    ${btn("italic", "Italic", () => apply(md.wrap(...sel(), "*")))}
    ${btn("link", "Link", link)}
    ${btn("rule", "Line", () => { const [t, s] = sel(); apply(md.insertRule(t, s)); })}
    ${btn("bullets", "Bullets", () => apply(md.togglePrefix(...sel(), "bullet")))}
    ${btn("checkbox", "Checkbox", () => apply(md.togglePrefix(...sel(), "check")))}
  </div>`;
}

/** Enter continues "- ", "* " and "[ ] " lines; Enter on an empty item ends the list. */
export function listKeys(e, onChange) {
  if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
  const el = e.currentTarget;
  if (el.selectionStart !== el.selectionEnd) return;
  const r = md.continueList(el.value, el.selectionStart);
  if (!r) return;
  e.preventDefault();
  el.value = r.text;
  el.setSelectionRange(r.start, r.end);
  onChange(r.text);
}

/**
 * Task Notes / Step Notes. Reading by default; a tap on the text (not a link or a checkbox)
 * starts editing; leaving the box or Esc goes back to reading. Saves as you type (debounced),
 * and on leaving, on switching screens and when the app goes to the background.
 *   owner: a key that changes when the notes belong to something else (task or step id)
 */
export function NotesArea({ label, owner, text, onSave, placeholder = "Tap to add notes" }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(text);
  const ref = useRef();
  const pending = useRef(null);
  const timer = useRef(0);
  const flush = () => {
    clearTimeout(timer.current);
    if (pending.current !== null) { const v = pending.current; pending.current = null; onSave(v); }
  };
  // Another task/step: save what was typed for the old one, load the new.
  useEffect(() => { setValue(text); setEditing(false); }, [owner]);
  useEffect(() => { if (!editing) setValue(text); }, [text]);
  useEffect(() => app.addFlusher(flush), [owner, onSave]);
  useEffect(() => () => flush(), [owner]);
  const change = (v) => {
    setValue(v);
    pending.current = v;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 600);
  };
  const start = () => {
    keepKeyboard();
    setEditing(true);
    setTimeout(() => { const el = ref.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 0);
  };
  const leave = () => { flush(); setEditing(false); };
  return html`<div class="notes">
    ${label && html`<div class="group-label">${label}</div>`}
    ${editing ? html`<${Toolbar} target=${ref} onChange=${change} />
        <${AutoText} inputRef=${ref} cls="notes-area" value=${value} placeholder="Write here. **bold**, *italic*, - bullets, [ ] checkboxes"
          onInput=${(e) => change(e.target.value)}
          onKeyDown=${(e) => { if (e.key === "Escape") { e.preventDefault(); leave(); } else listKeys(e, change); }}
          onBlur=${() => setTimeout(() => { if (document.activeElement !== ref.current && !document.querySelector(".dialog")) leave(); }, 120)} />`
      : html`<div class="notes-box" onClick=${(e) => { if (!value.trim() && !e.target.closest("a, .check")) start(); }}>
          ${value.trim() ? html`<${MarkdownView} body=${value} onTapText=${start}
              onCheck=${(line) => { const v = md.toggleCheck(value, line); setValue(v); onSave(v); }} />`
            : html`<span class="ph">${placeholder}</span>`}
        </div>`}
  </div>`;
}
