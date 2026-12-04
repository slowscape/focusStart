// Local-date helpers (mirror of app/core/dates.py). No DOM.
// Dates are ISO strings "YYYY-MM-DD"; timestamps are ISO with the local offset in effect when
// written ("2026-11-16T09:00:00-08:00"), exactly as the desktop app writes them. A timestamp's
// day is the wall-clock date written in it, so a step done at 23:30 stays on that day.

export const REPEATS = ["daily", "weekdays", "weekly", "monthly"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August",
  "September", "October", "November", "December"];

const pad = (n) => String(n).padStart(2, "0");

/** A Date as an ISO timestamp with its local offset, seconds precision. */
export function toIso(d) {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  const a = Math.abs(off);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:` +
    `${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

/** The local calendar date of a Date, as "YYYY-MM-DD". */
export function isoDate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Wall-clock date of an ISO timestamp (keeps its own offset). */
export function localDateOf(ts) {
  return ts ? ts.slice(0, 10) : null;
}

export function isValidDate(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = parse(s);
  return isoDate(d) === s;
}

export function isValidTimestamp(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?)?(Z|[+-]\d{2}:?\d{2})?$/.test(s)
    && isValidDate(s.slice(0, 10));
}

/** "YYYY-MM-DD" -> a local Date at noon (noon keeps DST shifts from changing the day). */
export function parse(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

export function addDays(s, n) {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

export function daysBetween(a, b) {   // b - a, in days
  return Math.round((parse(b) - parse(a)) / 86400000);
}

/** Monday = 0 ... Sunday = 6 (Python's weekday()). */
export function weekday(s) {
  return (parse(s).getDay() + 6) % 7;
}

export function weekStart(s, weekStarts = "monday") {
  const off = weekStarts === "sunday" ? (weekday(s) + 1) % 7 : weekday(s);
  return addDays(s, -off);
}

export function weekEnd(s, weekStarts = "monday") {
  return addDays(weekStart(s, weekStarts), 6);
}

function addMonth(s, day) {
  let [y, m] = s.split("-").map(Number);
  if (m === 12) { y += 1; m = 1; } else m += 1;
  const last = new Date(y, m, 0).getDate();   // day 0 of the next month = last of this one
  return `${y}-${pad(m)}-${pad(Math.min(day, last))}`;
}

/** First date after today in the series `anchor` belongs to (at least one step after it). */
export function nextOccurrence(rule, anchor, today) {
  let d = anchor || today;
  const day = Number(d.slice(8, 10));
  for (;;) {
    if (rule === "weekdays") {
      d = addDays(d, 1);
      while (weekday(d) >= 5) d = addDays(d, 1);
    } else if (rule === "weekly") d = addDays(d, 7);
    else if (rule === "monthly") d = addMonth(d, day);
    else d = addDays(d, 1);
    if (d > today) return d;
  }
}

export function dayName(s) { return DAYS[parse(s).getDay()]; }
export function monthName(s) { return MONTHS[parse(s).getMonth()]; }

/** "Monday, November 16" */
export function longLabel(s) {
  return `${dayName(s)}, ${monthName(s)} ${Number(s.slice(8, 10))}`;
}

/** Short date label for a planned date: Today / Tomorrow / weekday / "Mon, Nov 23". */
export function dateLabel(iso, today) {
  if (!iso) return "";
  if (iso <= today) return "Today";
  const n = daysBetween(today, iso);
  if (n === 1) return "Tomorrow";
  if (n < 7) return dayName(iso);
  return `${dayName(iso).slice(0, 3)}, ${monthName(iso).slice(0, 3)} ${Number(iso.slice(8, 10))}`;
}
