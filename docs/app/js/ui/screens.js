// The three task screens: My Day, Upcoming, Lists.
import { html, useState, useRef } from "./h.js";
import { app } from "../app.js";
import { Icon, IconButton, AllClear, TagDots, HeadIcons, openMenu, prompt, openDialog, pickDate } from "./common.js";
import { TaskCard, taskTags } from "./cards.js";
import { QuickAdd } from "./quickadd.js";
import { pressToDrag, moved } from "./reorder.js";
import { longLabel, dateLabel, addDays, weekEnd, dayName } from "../core/dates.js";
import { remainingSteps, doneSteps } from "../core/models.js";
import { Notice } from "./notice.js";

function qaOf(el) { return el && el.closest(".screen")?.querySelector(".qa")?._qa; }

// ------------------------------------------------------------------ My Day
export function MyDay() {
  const svc = app.svc, today = svc.today();
  const [addWhen, setAddWhen] = useState("");   // "" today | "tomorrow" | ISO date
  const tasks = app.withLeaving(svc.myDay(), (t) => t.planned_date && t.planned_date <= today);
  const ids = tasks.map((t) => t.id);
  const p = svc.progress();
  const whenIso = addWhen === "tomorrow" ? addDays(today, 1) : addWhen;
  const whenLabel = addWhen === "" ? "" : addWhen === "tomorrow" ? "Tomorrow" : dateLabel(addWhen, today);
  const added = (when) => { if (when !== today) app.toast("Added to " + (when === addDays(today, 1) ? "tomorrow" : dateLabel(when, today))); };

  return html`<div class="screen">
    <div class="head enter">
      <div class="titles"><h1 class="hero">My Day</h1><div class="subtitle">${longLabel(today)}</div>
        ${(p.stepsDone > 0 || p.tasksDone > 0) && html`<div class="badges">
          ${p.stepsDone > 0 && html`<button type="button" class="chip sm done" onClick=${() => app.go("history")}>${p.stepsDone} ${p.stepsDone === 1 ? "Step" : "Steps"} Done</button>`}
          ${p.tasksDone > 0 && html`<button type="button" class="chip sm done" onClick=${() => app.go("history")}>${p.tasksDone} ${p.tasksDone === 1 ? "Task" : "Tasks"} Done</button>`}
        </div>`}
      </div>
      <${HeadIcons} />
    </div>
    <${Notice} />
    <div class="scroll enter">
      <div class="cards">
        ${tasks.map((t, i) => html`<${TaskCard} key=${t.id} t=${t} index=${i} ids=${ids} soft
            onReorder=${(order) => app.mutate((s) => s.reorderTasks(order))} />`)}
      </div>
      ${svc.myDay().length === 0 && !tasks.length && (app.welcome
        ? html`<div class="empty"><div class="halo"><img src="icons/icon-192.png" width="64" height="64" alt="" /></div>
            <h2>Welcome to StepTask</h2>
            <div class="msg">Type a task below and press Enter. Break it into small steps with “+ Step”. Your tasks stay on this device.</div></div>`
        : html`<${AllClear} action="Add something for tomorrow" onAction=${(e) => { setAddWhen("tomorrow"); qaOf(e.currentTarget)?.focus(); }} />`)}
    </div>
    <div class="bottom">
      <${QuickAdd} draftKey="myday"
        placeholder=${addWhen === "" ? (innerWidth < 360 ? "Add a task…" : "Add a task…  (/ list, # tag)") : `Add for ${addWhen === "tomorrow" ? "tomorrow" : whenLabel}…`}
        chip=${{ label: addWhen === "" || addWhen === "tomorrow" ? "Tomorrow" : whenLabel + "  ✕", on: addWhen !== "" }}
        onChip=${(api) => { if (api.hasText()) api.submit(addDays(today, 1)); else setAddWhen(addWhen === "" ? "tomorrow" : ""); }}
        showCalendar
        onDate=${(iso, api) => {
          const when = iso <= today ? "" : iso;
          if (api.hasText()) api.submit(when || today); else setAddWhen(when);
          api.focus();
        }}
        onAdd=${(f, when, s) => {
          const d = when || whenIso || today;
          s.addTask(f.text, d, f.listId, f.tagIds);
          added(d);
          if (d === today) setTimeout(() => { const sc = document.querySelector(".screen .scroll"); sc && sc.scrollTo({ top: sc.scrollHeight, behavior: "smooth" }); }, 30);
        }} />
    </div>
  </div>`;
}

// ------------------------------------------------------------------ Upcoming
export function Upcoming() {
  const svc = app.svc, today = svc.today();
  const [addDate, setAddDate] = useState("");   // "" = tomorrow
  const tomorrow = addDays(today, 1);
  const weekEndDay = weekEnd(today, svc.data.settings.week_starts);
  const section = (t) => !t.planned_date ? "No date" : t.planned_date === tomorrow ? "Tomorrow"
    : t.planned_date <= weekEndDay ? dayName(t.planned_date) : "Later";
  const rows = [...svc.upcoming(), ...svc.undated()];
  const ids = rows.map((t) => t.id);
  const addLabel = addDate === "" ? "Tomorrow" : dateLabel(addDate, today);

  function drop(from, to) {
    const movedTask = rows[from];
    const order = moved(ids, from, to);
    // The task it lands next to decides its day (dropping among "No date" clears it).
    const neighbour = svc.task(order[to + 1]) || svc.task(order[to - 1]);
    const sameSection = (t) => section(t) === section(neighbour);
    app.mutate((s) => {
      if (neighbour && neighbour.planned_date !== movedTask.planned_date) s.updateTask(movedTask.id, { planned_date: neighbour.planned_date });
      s.reorderTasks(order.filter((id) => id === movedTask.id || sameSection(s.task(id))));
    });
  }

  let last = null;
  const items = [];
  rows.forEach((t, i) => {
    const sec = section(t);
    if (sec !== last) { items.push(html`<div class="section-label" key=${"s" + sec}>${sec}</div>`); last = sec; }
    items.push(html`<${TaskRow} key=${t.id} t=${t} index=${i} showDate=${sec === "Later"} onDrop=${drop} />`);
  });

  function dayMenu(anchor, api) {
    const days = [];
    for (let i = 1; i <= 7; i++) { const d = addDays(today, i); days.push(d); }
    openMenu(anchor, [
      ...days.map((d) => ({ label: dateLabel(d, today), icon: "calendar",
        onClick: () => { if (api.hasText()) api.submit(d); else setAddDate(d === tomorrow ? "" : d); } })),
      { label: "Pick a date…", icon: "calendar", onClick: () => pickDate((iso) => {
        const d = iso <= today ? tomorrow : iso;
        if (api.hasText()) api.submit(d); else setAddDate(d === tomorrow ? "" : d);
      }) },
    ]);
  }

  return html`<div class="screen">
    <div class="head enter"><div class="titles" style="flex:1"><h1 class="hero">Upcoming</h1></div><${HeadIcons} /></div>
    <${Notice} />
    <div class="scroll enter">
      <div class="cards">${items}</div>
      ${!rows.length && html`<div class="empty"><div class="msg">Nothing planned ahead. Add something below whenever you like.</div></div>`}
    </div>
    <div class="bottom">
      <${QuickAdd} draftKey="upcoming" placeholder=${`Add for ${addDate === "" ? "tomorrow" : addLabel}…`}
        chip=${{ label: addLabel + " ▾", on: false }}
        onChip=${(api) => { const el = document.activeElement; dayMenu(document.querySelector(".screen .qa .chip") || el, api); }}
        onAdd=${(f, when, s) => {
          const d = when || addDate || tomorrow;
          s.addTask(f.text, d, f.listId, f.tagIds);
          app.toast("Added to " + (d === tomorrow ? "tomorrow" : dateLabel(d, today)));
        }} />
    </div>
  </div>`;
}

export function TaskRow({ t, index, showDate, onDrop }) {
  const ref = useRef();
  const rem = remainingSteps(t).length, total = rem + doneSteps(t).length;
  const list = app.svc.listById(t.list_id);
  const sub = [total ? `${rem} of ${total} steps left` : "", list ? list.name : ""].filter(Boolean).join(" · ");
  return html`<div class="trow" ref=${ref} role="button" tabindex="0"
      onPointerDown=${(e) => pressToDrag(e, { item: ref.current, selector: ".trow", index, onDrop, onTap: () => app.go("task", { id: t.id }) })}
      onKeyDown=${(e) => { if (e.key === "Enter") app.go("task", { id: t.id }); }}
      onContextMenu=${(e) => e.preventDefault()}>
    <div class="main"><div class="t"><${TagDots} tags=${taskTags(t)} />${t.title}</div>${sub && html`<div class="sub">${sub}</div>`}</div>
    ${showDate && html`<div class="when">${dateLabel(t.planned_date, app.svc.today())}</div>`}
  </div>`;
}

// ------------------------------------------------------------------ Lists
export function Lists() {
  const svc = app.svc, today = svc.today();
  const [panel, setPanel] = useState(false);
  const [addWhen, setAddWhen] = useState("");   // "" no date | "tomorrow" | ISO
  if (!app.currentListId || !svc.listById(app.currentListId)) app.currentListId = svc.defaultListId();
  const list = svc.listById(app.currentListId);
  const tasks = app.withLeaving(svc.listTasks(list.id), (t) => t.list_id === list.id);
  const ids = tasks.map((t) => t.id);
  const whenLabel = addWhen === "" ? "" : addWhen === "tomorrow" ? "Tomorrow" : dateLabel(addWhen, today);

  function listMenu(anchor) {
    openMenu(anchor, [
      { label: "Rename list…", icon: "edit", onClick: () => prompt({ title: "Rename list", value: list.name, onOk: (v) => app.mutate((s) => s.renameList(list.id, v)) }) },
      { label: "New list…", icon: "add", onClick: () => newList() },
      svc.data.lists.length > 1 ? { label: "Delete list…", icon: "delete", onClick: () => deleteList(list) } : null,
    ]);
  }

  return html`<div class="screen">
    <div class="head enter" style="padding-left:8px">
      <${IconButton} icon="menu" label="All lists" onClick=${() => setPanel(true)} />
      <div class="titles" style="flex:1"><h1 class="hero">${list.name}</h1></div>
      <${IconButton} icon="more" label="List options" onClick=${(e) => listMenu(e.currentTarget)} />
      <${HeadIcons} />
    </div>
    <${Notice} />
    <div class="scroll enter">
      <div class="cards">
        ${tasks.map((t, i) => html`<${TaskCard} key=${t.id} t=${t} index=${i} ids=${ids}
            onReorder=${(order) => app.mutate((s) => s.reorderTasks(order))} />`)}
      </div>
      ${!svc.listTasks(list.id).length && !tasks.length && html`<${AllClear} title="This list is clear." />`}
    </div>
    <div class="bottom">
      <${QuickAdd} draftKey=${"lists:" + list.id} allowLists=${false}
        placeholder=${addWhen === "" ? `Add to ${list.name}…  (# tag)` : `Add for ${addWhen === "tomorrow" ? "tomorrow" : whenLabel}…`}
        chip=${{ label: addWhen === "" || addWhen === "tomorrow" ? "Tomorrow" : whenLabel + "  ✕", on: addWhen !== "" }}
        onChip=${(api) => { if (api.hasText()) api.submit(addDays(today, 1)); else setAddWhen(addWhen === "" ? "tomorrow" : ""); }}
        showCalendar
        onDate=${(iso, api) => { if (api.hasText()) api.submit(iso); else setAddWhen(iso); api.focus(); }}
        onAdd=${(f, when, s) => {
          const d = when || (addWhen === "tomorrow" ? addDays(today, 1) : addWhen) || null;
          s.addTask(f.text, d, list.id, f.tagIds);
          if (d) app.toast("Added for " + (d === today ? "today" : d === addDays(today, 1) ? "tomorrow" : dateLabel(d, today)));
        }} />
    </div>
    ${panel && html`<${ListsPanel} onClose=${() => setPanel(false)} />`}
  </div>`;
}

function newList() {
  prompt({ title: "New list", placeholder: "List name", ok: "Create", onOk: (v) => {
    const l = app.mutate((s) => s.ensureList(v));
    if (l) { app.currentListId = l.id; app.refresh(); }
  } });
}

function deleteList(list) {
  const svc = app.svc;
  const count = svc.data.tasks.filter((t) => t.list_id === list.id).length;
  const others = svc.lists().filter((l) => l.id !== list.id);
  const target = { current: others[0].id };
  openDialog({
    title: `Delete “${list.name}”?`,
    text: count ? "Move its tasks (finished ones too, so History keeps them) to:" : "This list has no tasks.",
    body: count ? html`<select class="select" style="width:100%" onChange=${(e) => { target.current = e.target.value; }}>
      ${others.map((l) => html`<option value=${l.id}>${l.name}</option>`)}</select>` : null,
    actions: [{ label: "Cancel" }, { label: "Delete", primary: true, onClick: () => {
      app.mutate((s) => s.deleteList(list.id, count ? target.current : null));
      app.currentListId = svc.defaultListId();
      app.toast("List deleted");
    } }],
  });
}

function ListsPanel({ onClose }) {
  const svc = app.svc;
  const lists = svc.lists();
  const ids = lists.map((l) => l.id);
  const pick = (id) => { app.currentListId = id; onClose(); app.refresh(); };
  return html`<div class="scrim" onClick=${onClose}></div>
    <nav class="side" aria-label="Lists">
      <div class="page-head"><div class="grow" style="font-size:var(--font-title);font-weight:600;padding-left:8px">Lists</div>
        <${IconButton} icon="close" label="Close" onClick=${onClose} /></div>
      <div class="side-list" style="flex:1;overflow-y:auto;padding:0 8px;position:relative">
        <div style="position:relative">
        ${lists.map((l, i) => html`<${ListRow} key=${l.id} l=${l} index=${i} on=${l.id === app.currentListId}
            count=${svc.incompleteCount(l.id)} onPick=${() => pick(l.id)}
            onDrop=${(from, to) => app.mutate((s) => s.reorderLists(moved(ids, from, to)))} />`)}
        </div>
        <button type="button" class="link" style="padding:12px;display:flex;gap:8px;align-items:center" onClick=${() => { onClose(); newList(); }}>
          <${Icon} name="add" size=${16} />New list</button>
      </div>
    </nav>`;
}

function ListRow({ l, index, on, count, onPick, onDrop }) {
  const ref = useRef();
  return html`<div class=${"lrow" + (on ? " on" : "")} ref=${ref} role="button" tabindex="0"
      onPointerDown=${(e) => pressToDrag(e, { item: ref.current, selector: ".lrow", index, onDrop, onTap: onPick })}
      onKeyDown=${(e) => { if (e.key === "Enter") onPick(); }}>
    <${Icon} name="list" size=${16} /><span style="overflow-wrap:anywhere;min-width:0">${l.name}</span>
    <span class="n">${count || ""}</span>
  </div>`;
}

