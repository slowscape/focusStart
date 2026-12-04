// Quick-add bar at the bottom of My Day, Upcoming and Lists (the web's QuickAdd.qml).
//   "/" at the start or after a space suggests lists (any case); picking one, or Enter on
//   "/word", adds to it ("Create" makes a new list named exactly as typed). Sticky chip.
//   "#" does the same for tags (several allowed). Chips sit on their own row above the field,
//   so the field never moves. Half-typed text and chips survive switching tabs (app.drafts).
import { html, useState, useRef, useEffect } from "./h.js";
import { app } from "../app.js";
import { Icon, DateButton } from "./common.js";

const TAG_RE = /(^|\s)#(\S+)/g;
const LIST_RE = /(^|\s)\/(\S+)/;

export function QuickAdd({ draftKey, allowLists = true, placeholder, chip, onChip, showCalendar, onDate, onAdd }) {
  const saved = app.drafts.get("qa:" + draftKey) || {};
  const [text, setText] = useState(saved.text || "");
  const [list, setList] = useState(saved.list || null);       // {id, name} id "" = create
  const [tags, setTags] = useState(saved.tags || []);         // [{id, name, color}]
  const [sug, setSug] = useState(null);                       // {pos, query, options, hi}
  const [dismissed, setDismissed] = useState(null);
  const ref = useRef();
  const state = useRef();
  state.current = { text, list, tags };
  useEffect(() => () => {
    const s = state.current;
    if (s.text || s.list || s.tags.length) app.drafts.set("qa:" + draftKey, s);
    else app.drafts.delete("qa:" + draftKey);
  }, [draftKey]);

  const svc = app.svc;
  function suggestFor(t, cur) {
    const i = Math.max(t.lastIndexOf("/", cur - 1), t.lastIndexOf("#", cur - 1));
    if (i < 0 || (i > 0 && t[i - 1] !== " ")) return null;
    const isTag = t[i] === "#";
    if (!isTag && !allowLists) return null;
    if (dismissed && dismissed.pos === i && dismissed.prefix === t.slice(0, i)) return null;
    const q = t.slice(i + 1, cur);
    const found = isTag ? svc.matchTags(q) : svc.matchLists(q);
    if (q.includes(" ") && !found.length) return null;
    const kind = isTag ? "tag" : "list";
    const options = found.map((m) => ({ kind, id: m.id, name: m.name, color: m.color || "", create: false }));
    if (q.trim() && !found.some((m) => m.name.toLowerCase() === q.trim().toLowerCase()))
      options.push({ kind, id: "", name: q.trim(), color: "", create: true });
    return options.length ? { pos: i, query: q, options, hi: 0 } : null;
  }
  const update = (t, cur) => setSug(suggestFor(t, cur));

  function choose(opt) {
    const end = sug.pos + 1 + sug.query.length;
    const t = (text.slice(0, sug.pos) + text.slice(end)).replace(/\s{2,}/g, " ").replace(/^\s+/, "");
    setText(t);
    if (opt.kind === "tag") {
      if (!tags.some((x) => x.name.toLowerCase() === opt.name.toLowerCase())) setTags([...tags, { id: opt.id, name: opt.name, color: opt.color }]);
    } else setList({ id: opt.id, name: opt.name });
    setSug(null);
    setTimeout(() => { const el = ref.current; if (el) { el.focus(); const p = Math.min(sug.pos, t.length); el.setSelectionRange(p, p); } }, 0);
  }

  function taskText(t = text) {
    let x = t.replace(TAG_RE, " ");
    if (allowLists) x = x.replace(LIST_RE, " ");
    return x.replace(/\s{2,}/g, " ").trim();
  }

  function submit(when = "") {
    let t = text, chosenList = list;
    const chips = [...tags];
    for (const m of t.matchAll(TAG_RE)) {
      if (!chips.some((x) => x.name.toLowerCase() === m[2].toLowerCase())) {
        const g = svc.findTag(m[2]);
        chips.push(g ? { id: g.id, name: g.name, color: g.color } : { id: "", name: m[2], color: "" });
      }
    }
    t = t.replace(TAG_RE, " ");
    if (allowLists) {
      const m = t.match(LIST_RE);
      if (m) {
        const l = svc.findList(m[2]);
        chosenList = l ? { id: l.id, name: l.name } : { id: "", name: m[2] };
        t = t.replace(m[0], " ");
      }
    }
    t = t.replace(/\s{2,}/g, " ").trim();
    if (!t) return;
    app.mutate((s) => {
      const listId = chosenList ? (chosenList.id || s.ensureList(chosenList.name).id) : null;
      const tagIdsOut = chips.map((x) => x.id || s.ensureTag(x.name).id);
      onAdd({ text: t, listId, tagIds: tagIdsOut }, when, s);
    });
    // Chips created by this add now exist: point them at the new list / tags.
    if (list && !list.id) { const l = svc.findList(list.name); if (l) setList({ id: l.id, name: l.name }); }
    setTags(tags.map((x) => { if (x.id) return x; const g = svc.findTag(x.name); return g ? { id: g.id, name: g.name, color: g.color } : x; }));
    setText("");
    setSug(null);
    ref.current && ref.current.focus();
  }
  const api = { hasText: () => taskText() !== "", submit, focus: () => ref.current && ref.current.focus() };

  const keyDown = (e) => {
    if (sug) {
      const n = sug.options.length;
      if (e.key === "ArrowDown") { e.preventDefault(); setSug({ ...sug, hi: (sug.hi + 1) % n }); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setSug({ ...sug, hi: (sug.hi + n - 1) % n }); return; }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); choose(sug.options[sug.hi]); return; }
      if (e.key === "Escape") { e.preventDefault(); setDismissed({ pos: sug.pos, prefix: text.slice(0, sug.pos) }); setSug(null); return; }
    }
    if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); submit(""); }
  };

  return html`<div class="qa" ref=${(el) => { if (el) el._qa = api; }}>
    ${sug && html`<div class="suggest" role="listbox">
      ${sug.options.map((o, i) => html`<button type="button" role="option" class=${i === sug.hi ? "hi" : ""}
          onPointerDown=${(e) => e.preventDefault()} onClick=${() => choose(o)}>
        ${o.kind === "tag" && !o.create ? html`<span class="dot" style=${`background:${o.color}`}></span>` : html`<${Icon} name=${o.create ? "add" : "list"} />`}
        <span>${o.create ? `Create ${o.kind} “${o.name}”` : (o.kind === "tag" ? "#" : "") + o.name}</span></button>`)}
    </div>`}
    ${(list || tags.length > 0) && html`<div class="qa-chips">
      ${list && html`<button type="button" class="chip sm wrap" title="Adding to this list. Tap to clear." onClick=${() => { setList(null); api.focus(); }}>
        List: ${list.id ? "" : "+ "}${list.name}  ✕</button>`}
      ${tags.map((g) => html`<button type="button" class="chip sm wrap" title="Tag for new tasks. Tap to remove."
          style=${g.color ? `background:color-mix(in srgb, ${g.color} 35%, transparent)` : ""}
          onClick=${() => { setTags(tags.filter((x) => x.name !== g.name)); api.focus(); }}>#${g.id ? "" : "+ "}${g.name}  ✕</button>`)}
    </div>`}
    <div class="qa-row">
      <input ref=${ref} class="field" value=${text} placeholder=${placeholder} aria-label="Add a task"
        enterkeyhint="enter" autocomplete="off" autocapitalize="sentences"
        onInput=${(e) => { setText(e.target.value); if (dismissed && e.target.value.slice(0, dismissed.pos) !== dismissed.prefix) setDismissed(null); update(e.target.value, e.target.selectionStart); }}
        onKeyUp=${(e) => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) update(e.target.value, e.target.selectionStart); }}
        onClick=${(e) => update(e.target.value, e.target.selectionStart)}
        onBlur=${() => setTimeout(() => setSug(null), 150)}
        onKeyDown=${keyDown} />
      ${chip && html`<button type="button" class=${"chip" + (chip.on ? " on" : "")} onClick=${() => onChip(api)}>${chip.label}</button>`}
      ${showCalendar && html`<${DateButton} onPick=${(iso) => onDate(iso, api)}><${Icon} name="calendar" /><//>`}
    </div>
  </div>`;
}
