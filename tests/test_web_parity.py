"""The web app (docs/app) and the desktop app read and write the same data file.

Runs the web core under Node; skipped when Node isn't installed."""
import json
import shutil
import subprocess
from datetime import date
from pathlib import Path

import pytest

from app.core.models import AppData

HELPER = Path(__file__).resolve().parents[1] / "docs" / "app" / "test" / "roundtrip.mjs"
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="Node.js not installed")


def _node(mode: str, stdin: str = "") -> dict:
    out = subprocess.run([NODE, str(HELPER), mode], input=stdin, capture_output=True,
                         text=True, encoding="utf-8", check=True, timeout=60)
    return json.loads(out.stdout)


def test_desktop_file_is_unchanged_by_the_web_app(svc):
    g = svc.add_tag("errand")
    t = svc.add_task("Groceries", date(2026, 11, 16), svc.ensure_list("Home").id, [g.id])
    a = svc.add_step(t.id, "Milk – café")
    svc.add_step(t.id, "Eggs")
    svc.set_step_notes(t.id, a.id, "oat")
    svc.complete_step(t.id, a.id)
    svc.set_repeat(t.id, "weekly")
    svc.set_task_pomodoro(t.id, False)
    u = svc.add_task("Call mom")
    svc.complete_task(u.id)
    n = svc.add_note("Trip\n[ ] passport")
    svc.set_note_pinned(n.id, True)
    svc.set_note_tags(n.id, [g.id])
    desktop = svc.data.to_dict()
    desktop["future_key"] = {"kept": True}
    desktop["tasks"][0]["steps"][0]["mood"] = "good"
    assert _node("load", json.dumps(desktop)) == desktop


def test_web_file_loads_on_desktop_unchanged():
    web = _node("make")
    data = AppData.from_dict(web)
    out = data.to_dict()
    # The web app doesn't use the timer: the desktop fills in its own Pomodoro defaults.
    out["settings"].pop("pomodoro"); web["settings"].pop("pomodoro")
    assert out == web
    t = data.tasks[0]
    assert t.repeat == "weekly" and t.completed_open and t.tag_ids == [data.tags[0].id]
    assert [s.notes for s in t.steps_in_order] == ["oat", ""]
    assert data.notes[0].pinned and data.notes[0].tag_ids == [data.tags[0].id]
