// Settings: appearance, effects, sound, week start, tags, and moving data between devices.
import { html, useState, useEffect } from "./h.js";
import { app } from "../app.js";
import { IconButton, openDialog, confirm, prompt } from "./common.js";
import { TAG_COLORS, taskDone } from "../core/models.js";
import { canInstall, install } from "./notice.js";

function Seg({ value, options, onPick }) {
  return html`<div class="seg" role="radiogroup">${options.map(([v, label]) => html`<button type="button" role="radio"
    aria-checked=${v === value} class=${v === value ? "on" : ""} onClick=${() => onPick(v)}>${label}</button>`)}</div>`;
}

export function downloadData() {
  const blob = new Blob([app.exportText()], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `steptask-data-${app.svc.today()}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function importFile() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.onchange = async () => {
    const f = input.files && input.files[0];
    if (!f) return;
    let data;
    const text = await f.text();
    try { data = JSON.parse(text); } catch { data = null; }
    const open = data && Array.isArray(data.tasks) ? data.tasks.filter((t) => !t.completed_at).length : 0;
    const notes = data && Array.isArray(data.notes) ? data.notes.length : 0;
    confirm({
      title: "Replace the data on this device?",
      text: data ? `The file has ${open} open ${open === 1 ? "task" : "tasks"}, ${notes} ${notes === 1 ? "note" : "notes"} and its history. What's here now is kept as a copy you can bring back from Settings.`
        : "That file doesn't look like StepTask data.",
      ok: "Replace",
      onOk: () => {
        try { app.importText(text); app.toast("Data imported"); }
        catch (e) { openDialog({ title: "Couldn't import", text: e.message }); }
      },
    });
  };
  input.click();
}

function pasteTasks() {
  const st = { text: "" };
  openDialog({
    title: "Paste tasks",
    text: "One task per line. Indented lines (a tab or two spaces) become steps of the task above. They go to My Day.",
    body: html`<textarea class="notes-area" style="min-height:140px" placeholder=${"Groceries\n  Milk\n  Bread\nCall the dentist"}
      onInput=${(e) => { st.text = e.target.value; }}></textarea>`,
    actions: [{ label: "Cancel" }, { label: "Add", primary: true, onClick: () => {
      let n = 0;
      app.mutate((s) => { n = s.addFromText(st.text, s.today()).length; });
      app.toast(`Added ${n} ${n === 1 ? "task" : "tasks"} to My Day`);
    } }],
  });
}

function restoreBefore() {
  const text = localStorage.getItem("steptask.before-import");
  if (!text) return;
  confirm({ title: "Bring back the data from before the last import?", text: "What's here now is replaced.", ok: "Bring back",
    onOk: () => { try { app.importText(text); app.toast("Data brought back"); } catch (e) { openDialog({ title: "Couldn't", text: e.message }); } } });
}

function TagRow({ g }) {
  return html`<div class="set-row">
    <span class="dot" style=${`background:${g.color};width:12px;height:12px`}></span>
    <div class="grow" style="overflow-wrap:anywhere">#${g.name}</div>
    <button type="button" class="btn flat" onClick=${() => openDialog({
      title: `#${g.name}`,
      body: html`<div class="swatches">${TAG_COLORS.map((c) => html`<button type="button" class=${"swatch" + (c === g.color ? " on" : "")}
        style=${`background:${c}`} aria-label=${"Colour " + c} onClick=${() => app.mutate((s) => s.updateTag(g.id, null, c))}></button>`)}</div>`,
      actions: [
        { label: "Rename…", onClick: () => { setTimeout(() => prompt({ title: "Rename tag", value: g.name, onOk: (v) => app.mutate((s) => s.updateTag(g.id, v.replace(/^#/, ""))) })); } },
        { label: "Delete", onClick: () => { setTimeout(() => confirm({ title: `Delete #${g.name}?`, text: "Tasks and notes keep everything else; just the tag goes.", onOk: () => app.mutate((s) => s.deleteTag(g.id)) })); } },
        { label: "Done", primary: true },
      ],
    })}>Edit</button>
  </div>`;
}

export function Settings() {
  const svc = app.svc, s = svc.data.settings;
  const set = (k, v) => app.mutate((sv) => sv.setSetting(k, v));
  const [persisted, setPersisted] = useState(null);
  useEffect(() => { navigator.storage && navigator.storage.persisted && navigator.storage.persisted().then(setPersisted, () => {}); }, []);
  const tags = svc.tags();
  const open = svc.data.tasks.filter((t) => !taskDone(t)).length;
  return html`<div class="screen">
    <div class="page-head"><${IconButton} icon="back" label="Back" onClick=${() => app.back()} />
      <div class="grow hero" style="font-size:var(--font-title);padding-left:4px">Settings</div></div>
    <div class="scroll enter">
      <div class="set-group"><h3>Look and feel</h3><div class="panel">
        <div class="set-row"><div class="grow">Appearance</div>
          <${Seg} value=${s.appearance} options=${[["system", "System"], ["light", "Light"], ["dark", "Dark"]]} onPick=${(v) => set("appearance", v)} /></div>
        <div class="set-row"><div class="grow">Celebrations<div class="hint">Confetti, the check pop and soft sounds.</div></div>
          <${Seg} value=${s.effects} options=${[["full", "Full"], ["calm", "Calm"], ["off", "Off"]]} onPick=${(v) => set("effects", v)} /></div>
        <div class="set-row"><div class="grow">Sound</div>
          <${Seg} value=${s.sound ? "on" : "off"} options=${[["on", "On"], ["off", "Off"]]} onPick=${(v) => set("sound", v === "on")} /></div>
        <div class="set-row"><div class="grow">Week starts on</div>
          <${Seg} value=${s.week_starts} options=${[["monday", "Monday"], ["sunday", "Sunday"]]} onPick=${(v) => set("week_starts", v)} /></div>
      </div></div>

      <div class="set-group"><h3>Tags</h3><div class="panel">
        ${tags.map((g) => html`<${TagRow} key=${g.id} g=${g} />`)}
        ${!tags.length && html`<div class="set-row"><div class="grow hint">No tags yet. Type #name when adding a task.</div></div>`}
      </div></div>

      <div class="set-group"><h3>Your data</h3><div class="panel">
        <div class="set-row"><div class="grow">Everything stays on this device: ${open} open ${open === 1 ? "task" : "tasks"}, ${svc.data.notes.length} ${svc.data.notes.length === 1 ? "note" : "notes"}.
          <div class="hint">${persisted === true ? "This browser keeps it for good." : "Install the app (or export now and then) so the browser keeps it."}</div></div></div>
        <div class="set-row"><div class="grow">Export<div class="hint">A file you can open in the StepTask desktop app or another device.</div></div>
          <button type="button" class="btn" onClick=${downloadData}>Export</button></div>
        <div class="set-row"><div class="grow">Import<div class="hint">A StepTask data file (from the desktop app or another device). Replaces what's here.</div></div>
          <button type="button" class="btn" onClick=${importFile}>Import…</button></div>
        <div class="set-row"><div class="grow">Paste tasks<div class="hint">Lines of text become tasks for today.</div></div>
          <button type="button" class="btn" onClick=${pasteTasks}>Paste…</button></div>
        ${localStorage.getItem("steptask.before-import") && html`<div class="set-row"><div class="grow">Before the last import<div class="hint">Bring back what was here.</div></div>
          <button type="button" class="btn" onClick=${restoreBefore}>Bring back…</button></div>`}
        ${canInstall() && html`<div class="set-row"><div class="grow">Install StepTask on this device</div><button type="button" class="btn primary" onClick=${install}>Install</button></div>`}
      </div></div>
      <p class="hint" style="color:var(--subtext);font-size:12px;padding:0 4px">StepTask web · No account, no server: your tasks never leave this device unless you export them.</p>
    </div>
  </div>`;
}
