// Every completed step and task, newest first (mirror of app/core/history.py). No DOM.
import { localDateOf, weekStart, daysBetween, longLabel } from "./dates.js";

export function events(data) {
  const names = Object.fromEntries(data.lists.map((l) => [l.id, l.name]));
  const out = [];
  for (const t of data.tasks) {
    const list = names[t.list_id] || "";
    for (const s of t.steps)
      if (s.done_at) out.push({ ts: s.done_at, kind: "step", text: s.text, taskTitle: t.title, listName: list, taskId: t.id, itemId: s.id });
    if (t.completed_at)
      out.push({ ts: t.completed_at, kind: "task", text: t.title, taskTitle: t.title, listName: list, taskId: t.id, itemId: t.id });
  }
  // Newest first. Within the same second a task sorts after its last step (it happened "after").
  const key = (e) => Math.floor(Date.parse(e.ts) / 1000);
  out.sort((a, b) => key(b) - key(a) || (b.kind === "task") - (a.kind === "task"));
  return out;
}

/** Finished tasks and steps: this week, this month, this year, all time. */
export function totals(data, today, weekStarts = "monday") {
  const windows = [["This week", weekStart(today, weekStarts)], ["This month", today.slice(0, 8) + "01"],
    ["This year", today.slice(0, 5) + "01-01"], ["All time", null]];
  const counts = windows.map(() => [0, 0]);
  for (const t of data.tasks) {
    const stamps = t.steps.filter((s) => s.done_at).map((s) => [localDateOf(s.done_at), 1]);
    if (t.completed_at) stamps.push([localDateOf(t.completed_at), 0]);
    for (const [d, isStep] of stamps)
      windows.forEach(([, start], i) => {
        if (start === null ? d !== null : start <= d && d <= today) counts[i][isStep]++;
      });
  }
  return windows.map(([label], i) => ({ label, tasks: counts[i][0], steps: counts[i][1] }));
}

export function dayLabel(d, today) {
  const delta = daysBetween(d, today);
  if (delta === 0) return "Today";
  if (delta === 1) return "Yesterday";
  const label = longLabel(d);
  return d.slice(0, 4) === today.slice(0, 4) ? label : `${label}, ${d.slice(0, 4)}`;
}

/** "9:05 AM" from a timestamp's own wall-clock time. */
export function timeLabel(ts) {
  const hh = Number(ts.slice(11, 13)), mm = ts.slice(14, 16);
  return `${hh % 12 || 12}:${mm} ${hh < 12 ? "AM" : "PM"}`;
}
