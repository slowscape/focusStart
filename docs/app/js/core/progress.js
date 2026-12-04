// Day-progress units and day-complete detection (mirror of app/core/progress.py). No DOM.
// Units: each step is 1 unit; a task with no steps is 1 unit.
//   done      = steps done today + step-less tasks completed today
//   remaining = open steps of open My Day tasks + open step-less My Day tasks
import { localDateOf } from "./dates.js";
import { remainingSteps, stepDone, taskDone } from "./models.js";

export const NEAR_FULL = 0.95;

export function inMyDay(t, today) {
  if (taskDone(t) || !t.planned_date) return false;
  return t.planned_date <= today;
}

/** [done, remaining, stepsDoneToday, tasksDoneToday] */
export function units(data, today) {
  let done = 0, remaining = 0, stepsDone = 0, tasksDone = 0;
  for (const t of data.tasks) {
    for (const s of t.steps) if (stepDone(s) && localDateOf(s.done_at) === today) stepsDone++;
    if (taskDone(t) && localDateOf(t.completed_at) === today) {
      tasksDone++;
      if (!t.steps.length) done++;
    }
    if (inMyDay(t, today)) remaining += t.steps.length ? remainingSteps(t).length : 1;
  }
  return [done + stepsDone, remaining, stepsDone, tasksDone];
}

function displayedFill(floor, computed, remaining) {
  if (remaining === 0) return Math.max(floor, computed);
  let shown = Math.max(floor, computed);
  if (shown >= 1.0) shown = Math.max(computed, NEAR_FULL);
  return shown;
}

export function compute(data, today, persist = true) {
  const [done, remaining, stepsDone, tasksDone] = units(data, today);
  const total = done + remaining;
  const computed = total ? done / total : 0.0;
  const s = data.settings;
  const dp = s.day_progress || {};
  const floor = dp.date === today ? Number(dp.floor || 0) : 0.0;
  const displayed = total ? displayedFill(floor, computed, remaining) : 0.0;
  if (persist) s.day_progress = { ...dp, date: today, floor: Math.max(floor, computed) };
  return { done, remaining, total, computed, displayed, stepsDone, tasksDone };
}
