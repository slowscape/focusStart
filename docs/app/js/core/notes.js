// Notes and the small markdown subset (mirror of app/core/notes.py). No DOM.
// Supported, and nothing more: **bold**, *italic*, [text](url) links, a `---` line, "- "/"* "
// bullets and "[ ] "/"[x] " checkboxes. Text stays plain text in the data file.
// The desktop renders "md" blocks through Qt's markdown; the web renders them with
// lineHtml()/inlineHtml() below (same rules, no library).

export const CHECK_RE = /^(\s*)\[( |x|X)\] ?(.*)$/;
export const BULLET_RE = /^(\s*)([-*]) (.*)$/;
export const RULE_RE = /^\s*(-{3,}|\*{3,}|_{3,})\s*$/;
const LINK_RE = /\[([^\]]*)\]\(([^)\s]*)\)/g;
const BOLD_RE = /\*\*(.+?)\*\*/g;
const ITALIC_RE = /(?<![*\p{L}\p{N}_])\*(?!\s)(.+?)(?<!\s)\*(?![*\p{L}\p{N}_])/gu;
const SAFE_LINK = /^(https?:\/\/|mailto:)/i;
export const BLANK = " ";

/** Python's str.splitlines() for the line breaks people type. */
export function splitLines(s) {
  if (!s) return [];
  const parts = s.split(/\r\n|\n|\r/);
  if (parts[parts.length - 1] === "") parts.pop();
  return parts;
}
const fold = (s) => s.toLowerCase();

// ------------------------------------------------------------------ reading
export function plain(text) {
  return text.replace(LINK_RE, (m, t, u) => t || u).replace(BOLD_RE, "$1").replace(ITALIC_RE, "$1");
}

export function lineText(line) {
  const m = line.match(CHECK_RE) || line.match(BULLET_RE);
  if (m) line = m[3];
  return RULE_RE.test(line) ? "" : plain(line).trim();
}

export function titleOf(body) {
  for (const line of splitLines(body)) {
    const t = lineText(line);
    if (t) return t;
  }
  return "";
}

export function previewOf(body, limit = 160) {
  const words = [];
  let seenTitle = false;
  for (const line of splitLines(body)) {
    const t = lineText(line);
    if (!t) continue;
    if (!seenTitle) { seenTitle = true; continue; }
    words.push(t);
  }
  const out = words.join("  ");
  return out.length <= limit ? out : out.slice(0, limit - 1).trimEnd() + "…";
}

export function checklistCounts(body) {
  let done = 0, total = 0;
  for (const line of splitLines(body)) {
    const m = line.match(CHECK_RE);
    if (m) { total++; if (m[2] === "x" || m[2] === "X") done++; }
  }
  return [done, total];
}

export function matches(body, query, tagNames = []) {
  const q = fold(query.trim());
  if (!q) return true;
  const hay = fold(plain(body)) + " " + fold(tagNames.join(" "));
  return q.split(/\s+/).every((part) => hay.includes(part));
}

export function toMarkdown(lines) {
  const out = [];
  let prev = "";
  lines.forEach((line, i) => {
    const nxt = i + 1 < lines.length ? lines[i + 1] : null;
    const nxtKind = nxt === null ? null : RULE_RE.test(nxt) ? "rule" : BULLET_RE.test(nxt) ? "bullet"
      : !nxt.trim() ? "blank" : "plain";
    const joins = nxtKind === "plain" || nxtKind === "blank";
    let kind;
    if (RULE_RE.test(line)) { out.push("", "---", ""); kind = "rule"; }
    else if (BULLET_RE.test(line)) { out.push(line); kind = "bullet"; }
    else if (!line.trim()) {
      if (prev === "bullet") out.push("");
      out.push(BLANK + (joins ? "  " : ""));
      kind = "blank";
    } else {
      if (prev === "bullet") out.push("");
      out.push(line.trimEnd() + (joins ? "  " : ""));
      kind = "plain";
    }
    prev = kind;
  });
  return out.join("\n");
}

/** Reading-view blocks: {kind:"title",text} | {kind:"md",markdown,lines} |
 *  {kind:"check",line,done,markdown,indent}. Empty lines kept, except at the very end. */
export function blocks(body, titleFirst = false) {
  const lines = splitLines(body);
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const out = [];
  let run = [];
  const flush = () => {
    if (run.length) out.push({ kind: "md", markdown: toMarkdown(run), lines: run });
    run = [];
  };
  let titled = !titleFirst;
  lines.forEach((line, i) => {
    if (!titled) {
      if (line.trim()) { titled = true; out.push({ kind: "title", text: lineText(line) || line.trim() }); }
      return;
    }
    const m = line.match(CHECK_RE);
    if (m) {
      flush();
      out.push({ kind: "check", line: i, done: m[2] === "x" || m[2] === "X", markdown: m[3],
        indent: Math.floor(m[1].replace(/\t/g, "    ").length / 2) });
    } else run.push(line);
  });
  flush();
  return out;
}

export function toggleCheck(body, lineIndex) {
  const lines = body.split("\n");
  if (lineIndex >= 0 && lineIndex < lines.length) {
    const m = lines[lineIndex].match(CHECK_RE);
    if (m) lines[lineIndex] = `${m[1]}[${m[2] === "x" || m[2] === "X" ? " " : "x"}] ${m[3]}`;
  }
  return lines.join("\n");
}

export function safeLink(url) { return SAFE_LINK.test(url.trim()); }

// ------------------------------------------------------------------ HTML for the web reading view
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Inline markdown -> safe HTML (escaped first; links only for http(s)/mailto). */
export function inlineHtml(text) {
  const links = [];
  let s = text.replace(LINK_RE, (m, t, u) => { links.push([t || u, u]); return `\u0000${links.length - 1}\u0000`; });
  s = esc(s).replace(BOLD_RE, "<b>$1</b>").replace(ITALIC_RE, "<i>$1</i>");
  return s.replace(/\u0000(\d+)\u0000/g, (m, i) => {
    const [t, u] = links[Number(i)];
    const label = esc(t).replace(BOLD_RE, "<b>$1</b>").replace(ITALIC_RE, "<i>$1</i>");
    return safeLink(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${label}</a>` : label;
  });
}

/** One "md" block's lines -> HTML, one line for one line (empty lines kept, bullets as lists). */
export function linesHtml(lines) {
  let html = "", inList = false;
  for (const line of lines) {
    const b = line.match(BULLET_RE);
    if (b) {
      if (!inList) { html += "<ul>"; inList = true; }
      const indent = Math.floor(b[1].replace(/\t/g, "    ").length / 2);
      html += `<li style="margin-left:${indent * 16}px">${inlineHtml(b[3])}</li>`;
      continue;
    }
    if (inList) { html += "</ul>"; inList = false; }
    if (RULE_RE.test(line)) html += "<hr>";
    else if (!line.trim()) html += "<div class=\"blank\"> </div>";
    else html += `<div>${inlineHtml(line)}</div>`;
  }
  if (inList) html += "</ul>";
  return html;
}

// ------------------------------------------------------------------ editing toolbar
// Each returns [newText, selStart, selEnd].
export function wrap(text, start, end, marker) {
  [start, end] = [Math.max(0, start), Math.min(text.length, end)].sort((a, b) => a - b);
  const sel = text.slice(start, end);
  const n = marker.length;
  if (sel && text.slice(Math.max(0, start - n), start) === marker && text.slice(end, end + n) === marker)
    return [text.slice(0, start - n) + sel + text.slice(end + n), start - n, end - n];
  if (sel.length > 2 * n && sel.startsWith(marker) && sel.endsWith(marker)) {
    const inner = sel.slice(n, -n);
    return [text.slice(0, start) + inner + text.slice(end), start, start + inner.length];
  }
  return [text.slice(0, start) + marker + sel + marker + text.slice(end), start + n, end + n];
}

export function insertLink(text, start, end, url, label = "") {
  [start, end] = [Math.max(0, start), Math.min(text.length, end)].sort((a, b) => a - b);
  const shown = text.slice(start, end) || label.trim() || url.trim();
  const piece = `[${shown}](${url.trim()})`;
  return [text.slice(0, start) + piece + text.slice(end), start + piece.length, start + piece.length];
}

export function insertRule(text, pos) {
  pos = Math.max(0, Math.min(text.length, pos));
  const piece = (pos === 0 || text[pos - 1] === "\n" ? "" : "\n") + "---\n";
  return [text.slice(0, pos) + piece + text.slice(pos), pos + piece.length, pos + piece.length];
}

export function togglePrefix(text, start, end, kind) {
  [start, end] = [Math.max(0, start), Math.min(text.length, end)].sort((a, b) => a - b);
  if (end > start && text[end - 1] === "\n") end -= 1;
  const first = text.lastIndexOf("\n", start - 1) + 1;
  let last = text.indexOf("\n", end);
  if (last < 0) last = text.length;
  const lines = text.slice(first, last).split("\n");
  const rx = kind === "bullet" ? BULLET_RE : CHECK_RE;
  const mark = kind === "bullet" ? "- " : "[ ] ";
  const hasAll = lines.filter((l) => l.trim()).every((l) => rx.test(l)) && lines.some((l) => l.trim());
  const out = lines.map((l) => {
    const indent = l.slice(0, l.length - l.trimStart().length);
    let body = l.slice(indent.length);
    if (hasAll) {
      const m = l.match(rx);
      return indent + (m ? m[3] : body);
    }
    const other = kind === "bullet" ? l.match(CHECK_RE) : l.match(BULLET_RE);
    if (other) body = other[3];
    return body || lines.length === 1 ? indent + mark + body : l;
  });
  const block = out.join("\n");
  return [text.slice(0, first) + block + text.slice(last), first + block.length, first + block.length];
}

/** Enter inside a list line: the text to insert, or null for a plain newline.
 *  Returns {text, start, end} for the whole field after Enter, like MarkdownField.qml. */
export function continueList(text, pos) {
  const lineStart = text.lastIndexOf("\n", pos - 1) + 1;
  const line = text.slice(lineStart, pos);
  const check = line.match(CHECK_RE);
  const bullet = check ? null : line.match(BULLET_RE);
  if (!check && !bullet) return null;
  const rest = check ? check[3] : bullet[3];
  const after = text.slice(pos, pos + 1);
  if (!rest.trim() && (after === "" || after === "\n")) {
    // Enter on an empty item ends the list: the line's marker goes away.
    return { text: text.slice(0, lineStart) + text.slice(pos), start: lineStart, end: lineStart };
  }
  const ins = "\n" + (check ? check[1] + "[ ] " : bullet[1] + bullet[2] + " ");
  return { text: text.slice(0, pos) + ins + text.slice(pos), start: pos + ins.length, end: pos + ins.length };
}
