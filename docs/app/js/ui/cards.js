// Task cards (My Day and Lists), as on the desktop. Nothing is cut short: cards grow.
//   tap the title -> open the task;  press and hold it -> rename in place
//   tap a step    -> edit it in place (Enter on an emptied step deletes it; its circle becomes an X)
//   drag the title, a step, or the card's edge -> reorder (touch: hold, then drag)
//   ring / card edge tap -> open the task;  "..." -> task menu;  "+ Step" -> add steps here
import { html, useState, useRef } from "./h.js";
import { app } from "../app.js";
import { Icon, IconButton, CheckCircle, DeleteDot, StepRing, InlineEdit, TagDots, openMenu, pickDate, confirm, keepKeyboard } from "./common.js";
import { pressToDrag, moved } from "./reorder.js";
import { remainingSteps, doneSteps, tagIds, repeatOf, completedOpen, taskDone } from "../core/models.js";
import { addDays } from "../core/dates.js";

export function taskTags(t) {
  return tagIds(t).map((i) => app.svc.tagById(i)).filter(Boolean);
}

export function taskMenu(anchor, t) {
  const svc = app.svc, today = svc.today();
  const setDate = (d) => app.mutate((s) => s.updateTask(t.id, { planned_date: d }));
  openMenu(anchor, [
    { label: "Open", icon: "edit", onClick: () => app.go("task", { id: t.id }) },
    "sep",
    { header: "Date" },
    { label: "Today", icon: "sun", onClick: () => setDate(today) },
    { label: "Tomorrow", icon: "calendar", onClick: () => setDate(addDays(today, 1)) },
    { label: "Pick a date…", icon: "calendar", onClick: () => pickDate((iso) => setDate(iso), t.planned_date) },
    t.planned_date ? { label: "No date", icon: "close", onClick: () => setDate(null) } : null,
    "sep",
    { header: "Move to list" },
    ...svc.lists().filter((l) => l.id !== t.list_id).map((l) => ({ label: l.name, icon: "list",
      onClick: () => { app.mutate((s) => s.updateTask(t.id, { list_id: l.id })); app.toast(`Moved to ${l.name}`); } })),
    "sep",
    { label: "Delete", icon: "delete", onClick: () => deleteTask(t) },
  ]);
}

export function deleteTask(t, after) {
  confirm({
    title: "Delete this task?",
    text: `“${t.title}” and its steps will be removed.`,
    onOk: () => {
      app.mutate((s) => s.deleteTask(t.id));
      app.toast("Task deleted");
      after && after();
    },
  });
}

export function TaskCard({ t, index, ids, soft, onReorder }) {
  const [renaming, setRenaming] = useState(false);
  const [editStep, setEditStep] = useState(null);
  const [adding, setAdding] = useState(() => app.drafts.has("step:" + t.id));
  const ref = useRef();
  const rem = remainingSteps(t), done = doneSteps(t);
  const total = rem.length + done.length;
  const open = () => app.go("task", { id: t.id });
  const drag = (e, extra = {}) => pressToDrag(e, {
    item: ref.current, selector: ".card", index,
    onDrop: (from, to) => onReorder(moved(ids, from, to)), ...extra,
  });
  const tags = taskTags(t);
  const repeat = repeatOf(t);

  return html`<div class=${"card" + (soft ? " soft" : "") + (taskDone(t) ? " leaving" : "")} ref=${ref} data-id=${t.id}
      onPointerDown=${(e) => { if (e.target === ref.current || e.target.classList.contains("card-top") || e.target.classList.contains("card-foot")) drag(e, { onTap: open }); }}
      onContextMenu=${(e) => e.preventDefault()}>
    <div class="card-top">
      ${total ? html`<button type="button" class="ring-btn" aria-label=${`Open (${done.length} of ${total} steps done)`}
            onClick=${open}><${StepRing} total=${total} done=${done.length} /></button>`
        : html`<${CheckCircle} done=${taskDone(t)} label="Mark task done" onToggle=${(on, el) => on && app.completeTask(t.id, el)} />`}
      <div class="card-title" role="button" tabindex="0" aria-label=${t.title}
          onPointerDown=${(e) => { if (!renaming) { e.stopPropagation(); drag(e, { onTap: open, onLongPress: () => { keepKeyboard(); setRenaming(true); } }); } }}
          onKeyDown=${(e) => { if (e.target !== e.currentTarget) return; if (e.key === "Enter") open(); if (e.key === "F2") setRenaming(true); }}>
        ${renaming
          ? html`<${InlineEdit} text=${t.title} draftKey=${"title:" + t.id}
              onCommit=${(v) => { app.mutate((s) => s.updateTask(t.id, { title: v })); setRenaming(false); }}
              onCancel=${() => setRenaming(false)} />`
          : html`<${TagDots} tags=${tags} />${t.title}${repeat ? html`<span class="repeat-mark" title="Repeats"> ↻</span>` : null}`}
      </div>
      <div class="card-actions">
        <${IconButton} icon="more" label="More" cls="sm" onClick=${(e) => taskMenu(e.currentTarget, t)} />
      </div>
    </div>
    ${total > 0 && html`<div class="steps">
      ${rem.map((s, i) => html`<${StepRow} key=${s.id} t=${t} s=${s} index=${i} editing=${editStep === s.id}
          onEdit=${(on) => setEditStep(on ? s.id : null)}
          onDrop=${(from, to) => app.mutate((sv) => sv.moveStep(t.id, rem[from].id, to))} />`)}
    </div>`}
    ${adding && html`<${AddStep} t=${t} onClose=${() => setAdding(false)} />`}
    ${total > 0 && html`<div class="card-foot">
      ${done.length > 0 ? html`<button type="button" class="small-btn" aria-expanded=${completedOpen(t)}
          onClick=${() => app.mutate((s) => s.setCompletedOpen(t.id, !completedOpen(t)))}>
          <${Icon} name=${completedOpen(t) ? "chevron" : "chevronR"} />Completed (${done.length})</button>` : html`<span></span>`}
      <button type="button" class="small-btn" onClick=${() => { keepKeyboard(); setAdding(true); }}>+ Step</button>
    </div>`}
    ${completedOpen(t) && done.length > 0 && html`<div class="steps">
      ${done.map((s) => html`<div class="row done" key=${s.id}>
        <${CheckCircle} done=${true} small allowUncheck label="Mark not done"
          onToggle=${() => app.mutate((sv) => sv.restoreStep(t.id, s.id))} />
        <div class="text">${s.text}</div></div>`)}
    </div>`}
    ${total === 0 && !adding && html`<button type="button" class="small-btn add-steps" onClick=${() => { keepKeyboard(); setAdding(true); }}>+ Add steps</button>`}
  </div>`;
}

function StepRow({ t, s, index, editing, onEdit, onDrop }) {
  const ref = useRef();
  return html`<div class="row" ref=${ref}
      onPointerDown=${(e) => { if (!editing) pressToDrag(e, { item: ref.current, selector: ".row", index, onDrop, onTap: () => { keepKeyboard(); onEdit(true); } }); }}
      onContextMenu=${(e) => e.preventDefault()}>
    ${editing
      ? html`<${DeleteDot} onDelete=${() => { onEdit(false); app.mutate((sv) => sv.deleteStep(t.id, s.id)); }} />`
      : html`<${CheckCircle} done=${false} onToggle=${(on, el) => app.completeStep(t.id, s.id, el)} label=${"Done: " + s.text} />`}
    ${editing
      ? html`<${InlineEdit} text=${s.text} draftKey=${"stepedit:" + s.id} deleteWhenEmptied
          onCommit=${(v) => { app.mutate((sv) => sv.editStep(t.id, s.id, v)); onEdit(false); }}
          onDelete=${() => { onEdit(false); app.mutate((sv) => sv.deleteStep(t.id, s.id)); }}
          onCancel=${() => onEdit(false)} />`
      : html`<div class="text">${s.text}</div>`}
  </div>`;
}

/** "+ Step": Enter adds and stays open for the next; Esc or an empty Enter closes. The
 *  half-typed step survives switching tabs (app.drafts). */
export function AddStep({ t, onClose, placeholder = "Another step…", autoFocus = true }) {
  const key = "step:" + t.id;
  const [v, setV] = useState(app.drafts.get(key) || "");
  const inputRef = useRef();
  const set = (x) => { setV(x); if (x) app.drafts.set(key, x); else app.drafts.delete(key); };
  return html`<div class="add-row" style="margin-left:32px">
    <input ref=${(el) => { if (el && !inputRef.current) { inputRef.current = el; if (autoFocus) setTimeout(() => el.focus(), 0); } }}
      class="field" value=${v} placeholder=${placeholder} enterkeyhint="enter" aria-label="New step"
      onInput=${(e) => set(e.target.value)}
      onKeyDown=${(e) => {
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          if (v.trim()) { app.mutate((s) => s.addStep(t.id, v)); set(""); }
          else onClose();
        } else if (e.key === "Escape") { set(""); onClose(); }
      }}
      onBlur=${() => { if (!v.trim()) onClose(); }} />
  </div>`;
}
