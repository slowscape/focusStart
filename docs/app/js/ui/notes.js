// Notes tab: the list (pinned first, then newest edited; search) and one note.
// A note opens in reading mode; only the pencil starts editing (owner: editing must not be
// easy to start by accident). Done/Esc end it. New notes open editing. Leaving a note that
// is completely empty deletes it. While editing, the header says "Saving…" / "Saved".
import { html, useState, useRef, useEffect } from "./h.js";
import { app } from "../app.js";
import { Icon, IconButton, TagDots, HeadIcons, openMenu, confirm, keepKeyboard } from "./common.js";
import { MarkdownView, Toolbar, listKeys } from "./markdown.js";
import * as md from "../core/notes.js";
import { tagIds } from "../core/models.js";
import { dayLabel, timeLabel } from "../core/history.js";
import { localDateOf } from "../core/dates.js";

let query = "";

function editedLabel(ts) {
  const d = localDateOf(ts), today = app.svc.today();
  return d === today ? timeLabel(ts) : dayLabel(d, today);
}

export function newNote() {
  keepKeyboard();
  const n = app.mutate((s) => s.addNote(""));
  if (n) app.go("note", { id: n.id, edit: true });
}

function noteMenu(anchor, n) {
  openMenu(anchor, [
    { label: n.pinned ? "Unpin" : "Pin to top", icon: n.pinned ? "pinOff" : "pin", onClick: () => app.mutate((s) => s.setNotePinned(n.id, !n.pinned)) },
    { label: "Delete", icon: "delete", onClick: () => deleteNote(n) },
  ]);
}

function deleteNote(n, after) {
  confirm({ title: "Delete this note?", text: md.titleOf(n.body) ? `“${md.titleOf(n.body)}” will be removed.` : "It will be removed.",
    onOk: () => { app.mutate((s) => s.deleteNote(n.id)); app.toast("Note deleted"); after && after(); } });
}

const noteTags = (n) => tagIds(n).map((i) => app.svc.tagById(i)).filter(Boolean);

export function Notes() {
  const [q, setQ] = useState(query);
  const notes = app.svc.notes(q);
  const pinned = notes.filter((n) => n.pinned), rest = notes.filter((n) => !n.pinned);
  const row = (n) => {
    const [done, total] = md.checklistCounts(n.body);
    const preview = md.previewOf(n.body);
    return html`<div class="trow note-row" key=${n.id} role="button" tabindex="0"
        onClick=${() => app.go("note", { id: n.id })} onKeyDown=${(e) => { if (e.key === "Enter") app.go("note", { id: n.id }); }}>
      <div class="main">
        <div class="t"><${TagDots} tags=${noteTags(n)} />${md.titleOf(n.body) || "Untitled"}${n.pinned ? html` <${Icon} name="pin" size=${13} cls="muted" />` : null}</div>
        ${preview && html`<div class="preview">${preview}</div>`}
        <div class="meta">${total ? `${done} of ${total} checked · ` : ""}${editedLabel(n.updated_at)}</div>
      </div>
      <${IconButton} icon="more" label="More" cls="sm" onClick=${(e) => { e.stopPropagation(); noteMenu(e.currentTarget, n); }} />
    </div>`;
  };
  return html`<div class="screen">
    <div class="head enter"><div class="titles" style="flex:1"><h1 class="hero">Notes</h1></div>
      <${IconButton} icon="add" label="New note" cls="accent" onClick=${newNote} /><${HeadIcons} /></div>
    ${(app.svc.data.notes.length > 0 || q) && html`<div class="search"><${Icon} name="search" />
      <input class="field" type="search" placeholder="Search notes" value=${q} aria-label="Search notes"
        onInput=${(e) => { query = e.target.value; setQ(e.target.value); }} /></div>`}
    <div class="scroll enter">
      <div class="cards">
        ${pinned.length > 0 && html`<div class="section-label">Pinned</div>`}
        ${pinned.map(row)}
        ${pinned.length > 0 && rest.length > 0 && html`<div class="section-label">Notes</div>`}
        ${rest.map(row)}
      </div>
      ${!notes.length && html`<div class="empty">
        <h2>${q ? `No notes match “${q}”` : "No notes yet"}</h2>
        ${!q && html`<div class="msg">Lists, ideas, things to remember. The first line is the title.</div>
          <button type="button" class="btn primary" onClick=${newNote}>New note</button>`}
      </div>`}
    </div>
  </div>`;
}

export function NoteEditor({ id, edit }) {
  const svc = app.svc;
  const n = svc.note(id);
  const [editing, setEditing] = useState(!!edit);
  const [body, setBody] = useState(n ? n.body : "");
  const [dirty, setDirty] = useState(false);
  const ref = useRef();
  const timer = useRef(0);
  const latest = useRef({ body, dirty });
  latest.current = { body, dirty };
  const save = () => {
    clearTimeout(timer.current);
    if (latest.current.dirty && svc.note(id)) { app.mutate((s) => s.updateNote(id, latest.current.body)); }
    if (latest.current.dirty) { latest.current.dirty = false; setDirty(false); }
  };
  useEffect(() => app.addFlusher(save), [id]);
  useEffect(() => () => { save(); if (app.svc.dropNoteIfEmpty(id)) { app.scheduleSave(); setTimeout(() => app.refresh(), 0); } }, [id]);
  useEffect(() => { if (editing && ref.current) { ref.current.focus(); const l = ref.current.value.length; ref.current.setSelectionRange(l, l); fit(); } }, [editing]);
  useEffect(() => {
    if (!editing) return;
    const key = (e) => { if (e.key === "Escape" && !document.querySelector(".dialog")) { e.preventDefault(); done(); } };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [editing]);
  if (!n) return html`<div class="screen"><div class="page-head"><${IconButton} icon="back" label="Back" onClick=${() => app.back()} /></div>
    <div class="empty"><div class="msg">This note isn't here any more.</div></div></div>`;

  function fit() { const el = ref.current; if (el) { el.style.height = "auto"; el.style.height = el.scrollHeight + 4 + "px"; } }
  const change = (v) => { setBody(v); setDirty(true); clearTimeout(timer.current); timer.current = setTimeout(save, 400); setTimeout(fit, 0); };
  function done() { save(); setEditing(false); }
  function startEdit() { keepKeyboard(); setBody(n.body); setEditing(true); }
  const tags = svc.tags(), mine = tagIds(n);

  return html`<div class="screen page">
    <div class="page-head">
      <${IconButton} icon="back" label="Back" onClick=${() => { save(); app.back(); }} />
      <div class="grow"><span class="status" role="status">
        ${editing ? html`${!dirty && html`<${Icon} name="check" />`}${dirty ? "Saving…" : "Saved"}` : `Edited ${editedLabel(n.updated_at)}`}
      </span></div>
      <${IconButton} icon="pin" label=${n.pinned ? "Unpin" : "Pin to top"} cls=${n.pinned ? "accent" : "muted"}
        onClick=${() => app.mutate((s) => s.setNotePinned(id, !n.pinned))} />
      ${editing ? html`<button type="button" class="btn flat" onClick=${done}><${Icon} name="check" size=${16} /> Done</button>`
        : html`<${IconButton} icon="edit" label="Edit" onClick=${startEdit} />`}
      <${IconButton} icon="more" label="More" onClick=${(e) => openMenu(e.currentTarget, [
        { label: "Delete", icon: "delete", onClick: () => deleteNote(n, () => app.back()) }])} />
    </div>
    ${(editing ? tags.length > 0 : mine.length > 0) && html`<div style="display:flex;flex-wrap:wrap;gap:8px;padding:0 16px 8px">
      ${tags.filter((g) => editing || mine.includes(g.id)).map((g) => { const on = mine.includes(g.id); return html`<button type="button"
          class="chip sm" disabled=${!editing} style=${on ? `background:color-mix(in srgb, ${g.color} 45%, transparent);opacity:1` : "opacity:1"}
          onClick=${() => app.mutate((s) => s.setNoteTags(id, on ? mine.filter((x) => x !== g.id) : [...mine, g.id]))}>${on && editing ? "✓ " : ""}#${g.name}</button>`; })}
    </div>`}
    ${editing && html`<div style="padding:0 16px"><${Toolbar} target=${ref} onChange=${change} /></div>`}
    <div class="note-page" onClick=${(e) => { if (editing && e.target.classList.contains("note-page")) ref.current && ref.current.focus(); }}>
      ${editing ? html`<textarea ref=${ref} class="note-edit" value=${body} aria-label="Note"
            placeholder="Title on the first line, then your note"
            onInput=${(e) => change(e.target.value)} onKeyDown=${(e) => listKeys(e, change)}></textarea>`
        : n.body.trim() ? html`<${MarkdownView} body=${n.body} titleFirst onCheck=${(line) => app.mutate((s) => s.toggleNoteCheck(id, line))} />`
        : html`<div class="subtitle">This note is empty. Tap the pencil to write.</div>`}
    </div>
  </div>`;
}
