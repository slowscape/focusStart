// History: everything finished, newest first, grouped by day, with totals. A row opens its task.
import { html, useState } from "./h.js";
import { app } from "../app.js";
import { Icon, IconButton, plural } from "./common.js";
import * as history from "../core/history.js";
import { localDateOf } from "../core/dates.js";

const PAGE = 150;

export function History() {
  const [shown, setShown] = useState(PAGE);
  const svc = app.svc, today = svc.today();
  const events = history.events(svc.data);
  const totals = history.totals(svc.data, today, svc.data.settings.week_starts);
  let last = null;
  const rows = [];
  for (const e of events.slice(0, shown)) {
    const day = localDateOf(e.ts);
    if (day !== last) { rows.push(html`<div class="section-label" key=${"d" + day}>${history.dayLabel(day, today)}</div>`); last = day; }
    rows.push(html`<div class="hrow" key=${e.kind + e.itemId} role="button" tabindex="0"
        onClick=${() => app.go("task", { id: e.taskId })} onKeyDown=${(k) => { if (k.key === "Enter") app.go("task", { id: e.taskId }); }}>
      <span class=${"mark" + (e.kind === "step" ? " step" : "")}><${Icon} name="check" /></span>
      <div class="main"><div style=${e.kind === "task" ? "font-weight:600" : ""}>${e.text}</div>
        <div class="sub">${e.kind === "step" ? `Step of ${e.taskTitle}` : "Task"}${e.listName ? " · " + e.listName : ""}</div></div>
      <span class="time">${history.timeLabel(e.ts)}</span>
    </div>`);
  }
  return html`<div class="screen">
    <div class="page-head"><${IconButton} icon="back" label="Back" onClick=${() => app.back()} />
      <div class="grow hero" style="font-size:var(--font-title);padding-left:4px">History</div></div>
    <div class="scroll enter">
      ${events.length > 0 && html`<div class="totals">${totals.map((t) => html`<div class="total">
        <div class="l">${t.label}</div><div class="n">${plural(t.tasks, "task")} · ${plural(t.steps, "step")}</div></div>`)}</div>`}
      ${rows}
      ${events.length > shown && html`<button type="button" class="btn" style="width:100%;margin-top:8px" onClick=${() => setShown(shown + PAGE)}>Show more</button>`}
      ${!events.length && html`<div class="empty"><div class="msg">Everything you finish will show up here.</div></div>`}
    </div>
  </div>`;
}
