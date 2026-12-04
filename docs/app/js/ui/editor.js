// One task: title, date, list, tags, repeat, steps (with their notes) and task notes.
// A finished task opens read-only (from History) with "Delete from history".
import { html, useState, useRef, useEffect } from "./h.js";
import { app } from "../app.js";
import { Icon, IconButton, CheckCircle, DeleteDot, InlineEdit, AutoText, StepRing, TagDots, openMenu, pickDate, confirm, plural, keepKeyboard } from "./common.js";
import { NotesArea, MarkdownView } from "./markdown.js";
import { AddStep, deleteTask, taskTags } from "./cards.js";
import { pressToDrag } from "./reorder.js";
import { remainingSteps, doneSteps, stepsInOrder, tagIds, repeatOf, taskDone, stepDone } from "../core/models.js";
import { addDays, dateLabel, localDateOf } from "../core/dates.js";
import { dayLabel, timeLabel } from "../core/history.js";

const REPEAT_LABELS = { "": "Doesn't repeat", daily: "Every day", weekdays: "Weekdays", weekly: "Every week", monthly: "Every month" };

export function TaskEditor({ id }) {
  const svc = app.svc;
  const t = svc.task(id);
  if (!t) return html`<div class="screen"><div class="page-head"><${IconButton} icon="back" label="Back" onClick=${() => app.back()} /></div>
    <div class="empty"><div class="msg">This task isn't here any more.</div></div></div>`;
  return taskDone(t) ? html`<${FinishedTask} t=${t} />` : html`<${OpenTask} t=${t} />`;
}

function OpenTask({ t }) {
  const svc = app.svc, today = svc.today();
  const [title, setTitle] = useState(t.title);
  const [editStep, setEditStep] = useState(null);
  const [notesOpen, setNotesOpen] = useState({});
  const titleRef = useRef();
  useEffect(() => setTitle(t.title), [t.id, t.title]);
  const saveTitle = () => { if (title.trim() && title.trim() !== t.title) app.mutate((s) => s.updateTask(t.id, { title: title.replace(/\n/g, " ") })); else setTitle(t.title); };
  useEffect(() => app.addFlusher(() => { const el = titleRef.current; if (el && document.activeElement === el) el.blur(); }), [t.id]);

  const rem = remainingSteps(t), done = doneSteps(t), total = rem.length + done.length;
  const tags = svc.tags(), mine = tagIds(t);
  const setDate = (d) => app.mutate((s) => s.updateTask(t.id, { planned_date: d }));
  const tomorrow = addDays(today, 1);
  const pd = t.planned_date;

  function finish(el) {
    const c = app.completeTask(t.id, el);
    if (c && !c.dayComplete) app.overlay = { kind: "taskDone", taskId: t.id };
    app.refresh();
  }
  function stepDoneNow(s, el) {
    const c = app.completeStep(t.id, s.id, el);
    if (c && c.taskCompleted && !c.dayComplete) { app.overlay = { kind: "taskDone", taskId: t.id }; app.refresh(); }
  }

  return html`<div class="screen page">
    <div class="page-head">
      <${IconButton} icon="back" label="Back" onClick=${() => app.back()} />
      <div class="grow"></div>
      <${IconButton} icon="more" label="More" onClick=${(e) => openMenu(e.currentTarget, [
        { label: "Delete task", icon: "delete", onClick: () => deleteTask(t, () => app.back()) },
      ])} />
    </div>
    <div class="scroll page-scroll" style="padding:0 16px 24px">
      <${AutoText} inputRef=${titleRef} cls="big-title" value=${title} aria-label="Task title"
        onInput=${(e) => setTitle(e.target.value)} onBlur=${saveTitle} enterkeyhint="done"
        onKeyDown=${(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } if (e.key === "Escape") { setTitle(t.title); setTimeout(() => e.target.blur()); } }} />

      <div class="field-row"><span class="label">Date</span><div class="ctrls">
        <button type="button" class=${"chip sm" + (pd && pd <= today ? " on" : "")} onClick=${() => setDate(today)}>Today</button>
        <button type="button" class=${"chip sm" + (pd === tomorrow ? " on" : "")} onClick=${() => setDate(tomorrow)}>Tomorrow</button>
        <button type="button" class=${"chip sm" + (pd && pd > tomorrow ? " on" : "")} onClick=${() => pickDate(setDate, pd)}>
          ${pd && pd > tomorrow ? dateLabel(pd, today) : "Pick a date…"}</button>
        <button type="button" class=${"chip sm" + (!pd ? " on" : "")} onClick=${() => setDate(null)}>No date</button>
      </div></div>
      <div class="field-row"><span class="label">List</span><div class="ctrls">
        <select class="select" aria-label="List" value=${t.list_id} onChange=${(e) => app.mutate((s) => s.updateTask(t.id, { list_id: e.target.value }))}>
          ${svc.lists().map((l) => html`<option value=${l.id} selected=${l.id === t.list_id}>${l.name}</option>`)}
        </select></div></div>
      <div class="field-row"><span class="label">Repeat</span><div class="ctrls">
        <select class="select" aria-label="Repeat" value=${repeatOf(t)} onChange=${(e) => app.mutate((s) => s.setRepeat(t.id, e.target.value))}>
          ${Object.entries(REPEAT_LABELS).map(([k, v]) => html`<option value=${k} selected=${k === repeatOf(t)}>${v}</option>`)}
        </select></div></div>
      <div class="field-row"><span class="label">Tags</span><div class="ctrls">
        ${tags.map((g) => { const on = mine.includes(g.id); return html`<button type="button" class="chip sm"
            style=${on ? `background:color-mix(in srgb, ${g.color} 45%, transparent)` : ""}
            aria-pressed=${on} onClick=${() => app.mutate((s) => s.setTaskTags(t.id, on ? mine.filter((x) => x !== g.id) : [...mine, g.id]))}>
            ${on ? "✓ " : ""}#${g.name}</button>`; })}
        ${!tags.length && html`<span class="subtitle" style="font-size:13px">Type #name in the add bar to make a tag.</span>`}
      </div></div>

      <div class="group-label">${total ? html`<${StepRing} total=${total} done=${done.length} size=${16} width=${2.5} />` : null}
        Steps${total ? ` · ${done.length} of ${total} done` : ""}</div>
      <div class="panel">
        <div class="steps" style="margin:0">
          ${rem.map((s, i) => html`<${EditorStep} key=${s.id} t=${t} s=${s} index=${i}
              editing=${editStep === s.id} onEdit=${(on) => setEditStep(on ? s.id : null)}
              notesOpen=${notesOpen[s.id] || !!s.notes} onNotes=${() => setNotesOpen({ ...notesOpen, [s.id]: !notesOpen[s.id] })}
              onDone=${(el) => stepDoneNow(s, el)}
              onDrop=${(from, to) => app.mutate((sv) => sv.moveStep(t.id, rem[from].id, to))} />`)}
        </div>
        <${AddStep} t=${t} autoFocus=${false} onClose=${() => {}} placeholder=${total ? "Add a step…" : "First small step…"} />
        ${done.length > 0 && html`<div class="group-label" style="margin-top:12px">Completed (${done.length})</div>
          <div class="steps" style="margin:0">${done.map((s) => html`<div key=${s.id}>
            <div class="row done">
              <${CheckCircle} done small allowUncheck label="Mark not done" onToggle=${() => app.mutate((sv) => sv.restoreStep(t.id, s.id))} />
              <div class="text">${s.text}</div></div>
            ${s.notes && html`<div class="step-notes"><${MarkdownView} body=${s.notes} /></div>`}
          </div>`)}</div>`}
      </div>

      <${NotesArea} label="Task Notes" owner=${t.id} text=${t.notes}
        onSave=${(v) => app.mutate((s) => s.updateTask(t.id, { notes: v }))} />
    </div>
    <div class="complete-bar">
      <button type="button" class="btn primary" onClick=${(e) => finish(e.currentTarget)}>
        ${total ? "Mark task done" : "Task Complete"}</button>
    </div>
  </div>`;
}

function EditorStep({ t, s, index, editing, onEdit, notesOpen, onNotes, onDone, onDrop }) {
  const ref = useRef();
  return html`<div class="row-wrap" ref=${ref} style="background:var(--card);position:relative;border-radius:6px">
    <div class="row"
        onPointerDown=${(e) => { if (!editing) pressToDrag(e, { item: ref.current, selector: ".row-wrap", index, onDrop, onTap: () => { keepKeyboard(); onEdit(true); } }); }}
        onContextMenu=${(e) => e.preventDefault()}>
      ${editing ? html`<${DeleteDot} onDelete=${() => { onEdit(false); app.mutate((sv) => sv.deleteStep(t.id, s.id)); }} />`
        : html`<${CheckCircle} done=${false} onToggle=${(on, el) => onDone(el)} label=${"Done: " + s.text} />`}
      ${editing ? html`<${InlineEdit} text=${s.text} draftKey=${"stepedit:" + s.id} deleteWhenEmptied
            onCommit=${(v) => { app.mutate((sv) => sv.editStep(t.id, s.id, v)); onEdit(false); }}
            onDelete=${() => { onEdit(false); app.mutate((sv) => sv.deleteStep(t.id, s.id)); }}
            onCancel=${() => onEdit(false)} />`
        : html`<div class="text">${s.text}</div>`}
      ${!editing && html`<button type="button" class="small-btn" title="Step notes" aria-label="Step notes" aria-expanded=${notesOpen}
          onPointerDown=${(e) => e.stopPropagation()} onClick=${onNotes} style=${s.notes ? "color:var(--accent)" : ""}>
          <${Icon} name="edit" size=${14} /></button>`}
    </div>
    ${notesOpen && html`<div class="step-notes"><${NotesArea} owner=${s.id} text=${s.notes || ""} placeholder="Tap to add step notes"
        onSave=${(v) => app.mutate((sv) => sv.setStepNotes(t.id, s.id, v))} /></div>`}
  </div>`;
}

function FinishedTask({ t }) {
  const done = doneSteps(t), all = stepsInOrder(t);
  const day = localDateOf(t.completed_at), today = app.svc.today();
  const list = app.svc.listById(t.list_id);
  return html`<div class="screen page">
    <div class="page-head"><${IconButton} icon="back" label="Back" onClick=${() => app.back()} /><div class="grow"></div></div>
    <div class="scroll page-scroll" style="padding:0 16px 24px">
      <div style="display:flex;gap:12px;align-items:flex-start">
        <${StepRing} total=${Math.max(1, all.length)} done=${all.length || 1} size=${28} width=${4} all />
        <div style="min-width:0"><div class="hero" style="font-size:var(--font-title)"><${TagDots} tags=${taskTags(t)} />${t.title}</div>
          <div class="subtitle">Finished ${dayLabel(day, today).replace(/^Today$/, "today").replace(/^Yesterday$/, "yesterday")} at ${timeLabel(t.completed_at)}${list ? " · " + list.name : ""}</div></div>
      </div>
      ${done.length > 0 && html`<div class="group-label">Completed steps (${done.length})</div>
        <div class="panel">${done.map((s) => html`<div key=${s.id}>
          <div class="row done"><span class="check small on" aria-hidden="true"><${Icon} name="check" /></span><div class="text" style="color:var(--text)">${s.text}</div></div>
          ${s.notes && html`<div class="step-notes"><${MarkdownView} body=${s.notes} /></div>`}</div>`)}</div>`}
      ${t.notes.trim() && html`<div class="group-label">Task Notes</div><div class="notes-box"><${MarkdownView} body=${t.notes} /></div>`}
    </div>
    <div class="complete-bar">
      <button type="button" class="btn" onClick=${() => confirm({
        title: "Delete from history?", text: `“${t.title}” and its finished steps leave History for good.`,
        onOk: () => { app.mutate((s) => s.deleteTask(t.id, true)); app.toast("Deleted from history"); app.back(); },
      })}>Delete from history</button>
    </div>
  </div>`;
}

/** Full-screen "Task complete" (after finishing a task from its page). Never auto-advances. */
export function TaskDoneView({ taskId, onClose }) {
  const svc = app.svc;
  const t = svc.task(taskId);
  if (!t) return null;
  const all = stepsInOrder(t), doneN = all.filter(stepDone).length;
  const next = svc.nextTaskAfter(t.id);
  return html`<div class="overlay" role="dialog" aria-label="Task complete">
    <div class="box">
      <div class="halo" style="margin:0 auto"><${StepRing} total=${Math.max(1, all.length)} done=${all.length || 1} size=${64} width=${7} all /></div>
      <h2>Task complete</h2>
      <p style="overflow-wrap:anywhere"><b style="color:var(--text)">${t.title}</b>${all.length ? html`<br />All ${plural(doneN, "step")} done` : null}</p>
      <div class="actions" style="flex-direction:column">
        ${next && html`<button type="button" class="btn primary" style="overflow-wrap:anywhere" onClick=${() => { onClose(); app.go("task", { id: next.id }); }}>Next up: ${next.title}</button>`}
        <button type="button" class=${"btn" + (next ? "" : " primary")} onClick=${() => { onClose(); app.go("myday"); }}>Back to My Day</button>
      </div>
    </div>
  </div>`;
}
