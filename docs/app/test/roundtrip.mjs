// Helper for tests/test_web_parity.py (desktop <-> web data files).
//   node roundtrip.mjs load < data.json   -> the web app's load + save of that file
//   node roundtrip.mjs make               -> a data file written by the web app's service
import { fromJson, newData } from "../js/core/models.js";
import { Service } from "../js/core/service.js";

const mode = process.argv[2];
if (mode === "load") {
  let text = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) text += chunk;
  process.stdout.write(JSON.stringify(fromJson(JSON.parse(text))));
} else if (mode === "make") {
  const svc = new Service(newData(), () => new Date(2026, 10, 16, 9));
  const g = svc.addTag("errand");
  const t = svc.addTask("Groceries", "2026-11-16", svc.ensureList("Home").id, [g.id]);
  const a = svc.addStep(t.id, "Milk");
  svc.addStep(t.id, "Eggs");
  svc.setStepNotes(t.id, a.id, "oat");
  svc.completeStep(t.id, a.id);
  svc.setRepeat(t.id, "weekly");
  svc.setCompletedOpen(t.id, true);
  const u = svc.addTask("Call mom", null);
  svc.completeTask(u.id);
  const n = svc.addNote("Trip\n[ ] passport\n**bold**");
  svc.setNotePinned(n.id, true);
  svc.setNoteTags(n.id, [g.id]);
  process.stdout.write(JSON.stringify(svc.data));
}
