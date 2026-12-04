# StepTask (formerly FocusStart): notes for Claude Code

Local-only to-do app for ADHD task initiation (Windows and macOS; Linux untested). Python 3.12 + PySide6 (QML, FluentWinUI3 style).
`SPEC.md` is the original brief. Where this file and SPEC.md disagree, this file wins:
the owner changed several things after trying the app (listed under "Decisions").

## Run and test
- Run: `launch.bat` on Windows, `launch.sh` / `launch.command` (double-click) on macOS/Linux (creates `.venv`, installs `requirements.txt`, starts `pythonw -m app`).
  With a console and logs: `.venv\Scripts\python -m app`. Data: `%APPDATA%\StepTask\` (`app.log` there;
  a legacy `%APPDATA%\FocusStart` folder is renamed to it on first run, see `main.default_data_dir`).
- Tests (core only, no Qt): `.venv\Scripts\python -m pip install -r requirements-dev.txt`, then `.venv\Scripts\python -m pytest`.
- After any QML change, run the app and check `app.log` for QML warnings (binding loops, null refs).
- Scripted screenshots: set `QSG_RENDER_LOOP=basic`. With the default threaded loop, animations don't
  advance while the display is off/locked, so fades, the tab underline and toasts look stuck.

## Architecture
- `app/core/`: pure Python, no Qt. All mutations go through `service.py`. `models.py` keeps unknown
  JSON keys in `extra` (forward compatibility). `store.py`: atomic writes, daily backups (14 kept),
  corrupt-file recovery, refuses newer `schema_version`. `progress.py`: today's done/remaining units (badges, Day complete).
  `history.py`, `notes.py` (notes titles/previews, markdown blocks, toolbar transforms), `pomodoro.py` (pure timer logic, time passed in), `printout.py` (what goes on a
  printed checklist; `qt/pdf.py` draws it with QPainter + QPdfWriter, no extra installs).
- `app/qt/`: thin bridge. `backend.py` is the QObject exposed to QML as `backend`. `models.py`:
  `KeyedListModel.sync()` emits real insert/remove/move rows (never resets; ListView transitions need
  that). `HistoryModel` pages rows via canFetchMore/fetchMore.
- `app/qml/`: `Main.qml` (navigation via a Loader; `appWindow` id is used by screens),
  `screens/`, `components/`, `theme/Theme.qml` (singleton: spacing, colours, motion, icon glyphs).

## Hard-won gotchas (do not regress)
- **PySide6 must stay below 6.10** (`requirements.txt`). From 6.10, Qt6Core imports `ucnv_open` from
  Windows' `icuuc.dll`; on the owner's work PC that fails ("procedure entry point ucnv_open could not
  be located"). 6.9.x has no ICU import. Use `PySide6-Essentials` + `PySide6-Addons`, not the `PySide6`
  meta-package (it drags in WebEngine/Pdf, ~135 MB).
- The work PC allows no installers. Only pip into `.venv`.
- **Never animate a whole page's opacity** (it reads as the window flashing). Inside an animation,
  `target: parent` resolves to the page, not the item. Name targets explicitly.
- **Don't combine a `displaced` transition with rows that collapse their own height** on remove
  (`ListView.delayRemove`): rows jump behind the header, then drop. Lists using delayRemove collapse
  have no `displaced` transition on purpose.
- Particles: `ImageParticle` colours can't change at runtime, and each painter's first burst is
  uncoloured, so painters are fixed per colour family and primed off-screen at startup. The particle
  system is `paused` while idle. Qt's software renderer (VMs, Remote Desktop) can't draw particles,
  so `Main.qml` falls back to `FallbackEffects.qml` when `GraphicsInfo.api` is Software.
- FluentWinUI3 adds its own Popup padding/insets. Set them all explicitly or content gets squeezed.
- Fluent `TextArea`/`TabButton` have style minimum sizes. `StepInput` overrides `implicitHeight`; tab
  widths derive from `appWindow.width` (deriving them from the TabBar caused a binding loop).
  The four tab widths must sum to <= the TabBar's availableWidth (`appWindow.tabSpace` subtracts its
  4+4 px padding and the two 36 px icons); otherwise the bar scrolls a few px per selected tab and the tabs shift on switch.
- Avoid `Drawer`, `StackView`, `SplitView`, `SwipeView` (Fluent falls back to Fusion). The Lists side
  panel is a custom slide-out.
- Text fields must not save only on blur: `IconButton` is TabFocus and Done/Skip are NoFocus, so
  Back/Skip task destroy or retarget a still-focused field. `NotesArea.qml` debounces saves, saves
  to the task the text belongs to, and flushes on destruction and on `appWindow.flushEdits()` (window close).
- Focus's action row uses `ActionButton` (sized to its text): Fluent's 96 px button minimum made
  three buttons 300 px wide, more than a 320 px window's 288, which pushed the whole Focus page 12 px
  into the right margin (the "uneven right padding").
- Header rows must fit 320 px: a RowLayout wider than the window pushes the whole page past the
  right edge (cards cut off). My Day's Done badges are compact Chips in a shrinkable right-to-left
  `Flow` between the title and Print, so they stack instead of widening the row.
- Tab buttons are `focusPolicy: Qt.NoFocus`: closing a Menu by clicking a tab left Fluent's white
  focus ring on it.
- Drag and drop uses `ReorderArea.qml` (a MouseArea with preventStealing over a title/step text):
  click = click, drag past 6 px = reorder. Delegates bind `transform: Translate { y: area.offset }`;
  the ListView exposes `property Item dropLine` for the accent drop line. Don't use DragHandler on
  cards: the ListView (a Flickable) steals the drag. `reorder_tasks(ids)` re-deals the order slots
  the given tasks already hold, so other views keep their order.
- `NotesArea` pins its TextArea to `availableWidth` (contentWidth too): otherwise the ScrollView
  can size from the first layout and clip notes on the right until the window is resized.
- Empty states bind to the *model's* `count` (e.g. `backend.myDayModel.count`): it changes at once,
  while the ListView's count waits for the delayRemove fade-outs to finish.
- Icons: bundled `app/assets/fonts/StepTaskIcons.ttf` (Fluent UI System Icons, MIT, 20 px regular),
  only the glyphs in `tools/subset_icons.py` ICONS. Adding an icon = add it there, rerun the tool,
  paste the printed table into `Theme.glyphs`. Don't rely on Windows' Segoe Fluent Icons.
  Centring (`Icon.qml`): Qt mis-measures this font per axis. Horizontal uses Qt's TextMetrics ink
  box (Qt draws without the glyph's left margin); vertical uses the ink centre from the outlines
  (third value in each `Theme.glyphs` row). Glyphs are drawn at 1.3x `size`. Buttons hosting an Icon
  set `padding: 0` (Fluent's is uneven).
- `launch.sh`/`launch.command` must keep LF line endings (`.gitattributes`) and the git executable bit.
- `main.pick_style` falls back to Fusion if this PySide6 build lacks FluentWinUI3, so the window still
  opens. Data folder per OS in `main.data_base_dir` (macOS Application Support, Linux XDG).
- Esc: Main's Esc shortcut is enabled only off tab screens, so screen-level Esc shortcuts never clash
  (two enabled shortcuts with the same key both stop working).

## Decisions made with the owner (differ from SPEC.md)
- Completed steps roll up into a per-task "Completed (N)" section in My Day. Its open/closed state
  persists per task (`extra.completed_open`); new tasks start closed. Clicking a done check restores it.
- **Done steps never move.** Step `order` is positional. `move_step` re-deals remaining steps into the
  slots they already hold; `restore_step` keeps position. There is no `skip_step`: in Focus, Skip and
  Left/Right just change the selected step, cycling through to-do steps only.
- Focus step bar: one segment per step in order; the current step is taller (no colour change);
  green = done, grey = to-do. Done steps are clickable (view only + "Mark not done").
- No Backspace-deletes-last-step on the plan page (holding Backspace deleted steps).
- Plan page prompt is static: "List actionable steps".
- Steps edit in wrapping fields; drag the grip to reorder (Alt+Up/Down while editing).
- Quick-add `/list`: case-insensitive match; a new name becomes a list exactly as typed; chip is sticky.
  The list chip has its own row above the field; the field row is pinned to the bottom and never
  moves or narrows (QuickAdd grows upward). Screens expose `bottomInset` so toasts sit above it.
- Quick-add dates: with a task typed, Tomorrow / the calendar (My Day) or a day menu pick (Upcoming)
  adds it for that date at once (one-off, `submit(when)`); with an empty field they set the sticky date.
- Pomodoro: 25/5/15, long break every 4; starts from a Start arrow. Focus -> break advances on its
  own with one soft chime. When a break ends, a full-window prompt (`BreakOverOverlay`, via the
  `breakOver` signal) asks "Continue <task> <step>?": Continue reopens Focus and resumes; End Task
  stops the timer and goes to My Day. The bar's square stop button stops and resets (`pomoStop`).
  Turning the timer off is only in Settings (hidden everywhere) or Edit task (`extra.pomodoro_off`).
- The bottom day-progress bar was removed (owner didn't like it). `core/progress.py` still computes
  done/remaining for the badges and the once-a-day "Day complete" celebration; its ratchet "floor"
  no longer drives any UI.
- Focus layout: the step text area has a fixed height (long text shrinks to fit); notes fill the
  middle; the action row and Done are pinned to the bottom so nothing shifts under the cursor.
- My Day shows "N Steps Done" and "N Tasks Done" badges. History tab lists every completion.
- History rows open their task. A finished task shows read-only (notes, completed steps) with
  "Delete from history" (confirmed; `delete_task(..., include_completed=True)`). No bulk clear.
- Notes: each step has its own notes (`Step.notes`, written only when non-empty); Focus shows the
  current step's "Step Notes" (fills the middle) and the smaller "Task Notes" below. Step-less tasks
  have task notes only. The finished-task page lists completed steps with their notes.
- No truncation of task or step text anywhere (cards grow; the editor title wraps). Only the Focus
  step text shrinks to fit its fixed area.
- Cards (My Day, Lists): a quick press on the title opens Focus without the timer; press and hold
  (~0.5 s, `ReorderArea.longPressEnabled`) renames it in place (`InlineText`). A quick press on a
  step edits it; Enter on an emptied step deletes it (`InlineText.deleteWhenEmptied`; clicking away
  from an emptied field cancels instead). While a step is being edited, its circle
  turns into an X (`DeleteDot`, same footprint as CheckCircle, never takes focus) that deletes it;
  tasks get no X (delete via the "..." menu). The edit box keeps the text where the label had it
  (its padding spills outside, row height unchanged).
  Dragging the title, a step, or the card's edge/empty space reorders; the edge/empty space also
  opens Focus on a click; the progress ring opens Focus without the timer; the play arrow opens Focus and starts it. "+ Step" (right, greyed) adds steps in the card,
  on the same line as "Completed (N)" (left). Focus: click the title or the big step text to edit.
  My Day's Done pills open History.
- Lists tab uses the same TaskCard as My Day. Its quick-add has Tomorrow/calendar (default: no date)
  and no "/" list command (always the shown list). Upcoming ends with a "No date" section.
- Drag and drop: My Day and list cards, steps inside cards, lists in the Lists panel, Upcoming rows
  (dropping among another day's tasks changes the date; "No date" clears it). Not tabs, not History.
- Tags: `AppData.tags` (id, name, colour from `TAG_COLORS`, no red); tasks hold `extra.tags`.
  Managed in Settings (rename, colour, delete). "#name" in quick-add picks/creates (sticky chips).
  Coloured dots sit inline just before the title text (styled-text prefix, so they line up).
- Repeat (Edit task): Daily / Weekdays / Weekly / Monthly in `extra.repeat`. Completing the task plans
  a fresh copy (steps unchecked, notes and tags kept) via `dates.next_occurrence`; undo removes it.
- Pomodoro is owned by the task whose Start began it; when that task completes the timer stops and
  the top strip goes away.
- History shows totals: this week, month, year, all time (`history.totals`).
- Background: Settings > Background picks a folder; shown on My Day only, true colours (no wash),
  cropped to fill, 0.1 s crossfade; rotates every 5/15/60 min or daily (deterministic by time).
- Cards are solid (`Theme.card`) everywhere; only My Day's are very slightly see-through
  (`Theme.cardSoft`, ListView `softCards`) and turn solid on hover (never darker).
- "All clear": the app ring with all three segments green over a green breathing halo.
- Tab switches slide the header and list only (`enterOffset` on My Day/Upcoming/Lists); the bottom
  add bar stays still. Upcoming rows show the task's list next to "N of M steps left".
- **No morning recap** (removed with its logic; old `last_recap_date`/`recap_history` keys sit in `extra`).
- App icon (`tools/generate_images.py`): the My Day progress ring, 3 segments, 2 green, on a dark disc.
- Focus primary button: "Step Complete" ("Task Complete" on a step-less task).
- Finishing a task in Focus shows a full-screen "Task complete" view: the task's ring with every
  segment green (one full ring for a step-less task), its title, "All N steps done", then
  "Next up: ..." / "Back to My Day". Never auto-advances.
- Print: My Day header print icon, Lists "..." menu. Saves a checklist PDF (18 pt, empty checkbox per
  task and remaining step) via a save dialog (default Documents), then opens it in the PDF viewer.
- Pomodoro limits live in `core/pomodoro.LIMITS` (Focus 180, Short 60, Long 120); UI uses the same.
- Renamed FocusStart -> **StepTask** (window title, messages, PDF). The GitHub repo/folder keep the old
  name. `main.default_data_dir` renames a legacy `FocusStart` data folder on first run (falls back to it
  if the rename fails, e.g. the old app is open).
- Break-over prompt shows the task's own step ring and "N of M steps done" (none for step-less tasks).
- Notes auto-bullets: a line starting "- ", "* " or "[ ] " (any indent) continues on Enter; Enter on an
  empty item ends the list; Shift+Enter is a plain newline (`MarkdownField` Keys.onPressed).
- Undo toast: 3 s (paused on hover); clicking it dismisses it; Undo still works.
- Settings > Appearance: System / Light / Dark (`settings.appearance`), applied via
  `QStyleHints.setColorScheme` (Qt 6.8+); the Fluent style and palette follow live.
- First-run welcome notice: never on Settings, and cleared for good once any task exists
  (`backend._welcome`, `noticeIsWelcome`). Other notices (save errors, backup restored) show everywhere.
- Settings > Pomodoro > "Display Pomodoro on notch" (`settings.pomodoro.notch`, default off):
  `PomodoroNotch.qml`, its own frameless always-on-top `Window` (exactly the bar's size, so it never
  blocks clicks; no tooltips, they'd be clipped) while the timer runs. A slim bar that never expands:
  phase + current step (elided) + time + small buttons: Continue (break over; a play icon on the
  sides), pause/resume, stop, complete (check: exactly Focus's main button, i.e. the current step,
  or the task when it has none; in Focus on that task it calls FocusView.done() so the full-screen
  "Task complete" shows), skip to the next step (2+ left). Black while focusing, green on a break,
  red when a break is over (owner's choice; an exception to the no-red guardrail).
  Docked to any edge: dragging follows the mouse along the nearest screen edge (own MouseArea
  drag; `startSystemMove` snapped back on Windows). Top hangs from the very top (notch); bottom,
  left and right stay inside the area not covered by the taskbar/Dock. On left/right the bar
  stands upright: the words row is rotated 90 degrees (left edge: reads top to bottom; right
  edge: the other way, bottom to top, so it faces the screen), the buttons stay
  upright, stacked. Square corners on the docked edge. Saved as `settings.pomodoro.notch_dock`
  {edge, pos = centre as a fraction along that edge}; double-click resets to top centre; a click
  without dragging opens StepTask. macOS: `qt/notch.py` raises the NSWindow above the menu bar and
  onto every Space via ctypes + the ObjC runtime (no pyobjc).
- "Current step" is shared: Focus reports its selection (`backend.setFocusStep`), the pill shows it
  (`pomoStepText`) and its skip (`backend.skipStep`) emits `focusStepChanged`, which Focus follows.
- Task Notes grow with their text (5 lines to start, one spare line below; `NotesArea.growHeight`);
  in Focus they stop at a quarter of the window (then scroll) and Step Notes keep >= 72 px.
- Focus "+ step" field is cleared when the task changes (text typed for one task used to be added
  to the next one: the likely cause of a step "inherited" by another task).
- **Notes tab** (4th text tab; History moved to a clock icon beside the gear, an "icon screen" like
  Settings: `appWindow.iconScreens`). `AppData.notes` (`Note`: body, pinned, tags in `extra.tags`);
  first line = title. List: Pinned then newest edited, search over title/body/tag names
  (`backend.noteQuery`), "..." Pin/Delete (confirmed). `NoteEditor.qml` opens in reading mode;
  only the pencil starts editing (owner: editing must not be easy to start); Done/Esc end it.
  New notes open editing; leaving an empty note (no text, tags or pin) deletes it.
  Ctrl+N on Notes/a note makes a new note. Tab labels drop to 13 px below 360 px wide.
- **Markdown in notes** (Notes tab, Task Notes, Step Notes): `**bold**`, `*italic*`, `[t](url)`,
  `---`, `- `/`* ` bullets, `[ ]`/`[x]` checkboxes; nothing else promised. Parsing and the toolbar's
  text transforms live in `core/notes.py` (tested); QML calls them via `backend.md*`. Reading uses
  `MarkdownView` (Qt's `Text.MarkdownText` per run of lines, checkbox lines as rows with a
  CheckCircle that ticks and saves); links open only for http(s)/mailto (`backend.openLink`).
  Reading text is selectable (`SelectableText`: read-only TextEdit, drag/double-click, Ctrl+C,
  right-click Copy / Select all; `persistentSelection` so the menu doesn't clear it). Selection
  stays within one block (title, a run of lines, or a checkbox line).
  `NotesArea` (task/step notes) has **no Edit button** (owner): a plain click on the reading view
  (`SelectableText.tapped` / the box's empty space; not a link or checkbox, see
  `MarkdownView.onControl`) starts editing; focus leaving (except to the toolbar's link box,
  `MarkdownToolbar.busy`) or Esc goes back to reading. Changing task/step leaves edit mode. The
  Notes tab keeps its pencil. While editing a note, the header shows "Saving…" / "Saved ✓"
  (owner felt unsure whether Back or Done saves: both do, and so does a 400 ms pause).
  Enter continues bullets and checkboxes.
- **Send to phone** (QR): My Day header phone icon + Lists "..." menu (`appWindow.sendToPhone`,
  `PhonePopup.qml`, `QrCode.qml` paints segno's matrix, black on white in both themes). The QR is a
  link to `docs/index.html` on GitHub Pages (`phone.PAGE`); the tasks ride after `#` (never sent
  to the server). Packing in `core/phone.py`: plain lines (steps start with a tab) -> raw deflate
  with a preset dictionary (`core/phone_dict.txt` == `docs/dict.txt`, byte for byte, `-text` in
  .gitattributes; a test checks) -> base-43 in QR alphanumeric characters (5.5 bits each), QR
  as two segments (link start = byte, data = alphanumeric), error level L. "#1DATA" = one code,
  "#2i.n.SID.CHUNK" = parts (cycle every 2.5 s; the page collects them in localStorage).
  `MAX_FRAGMENT` keeps a code at version <= 25. The page has its own inflate (browser
  DecompressionStream can't take a dictionary). Changing the dictionary breaks old links: bump
  the format digit instead. Content = `printout.from_tasks` (same as Print). `segno` is in
  requirements.txt (pure Python).
- Unfinished typing survives tab switches (screens are rebuilt per switch): `appWindow.drafts`
  (memory only) holds QuickAdd text + chips per screen (`draftKey`) and a card's half-typed
  "+ Step" (`step:<taskId>`); an in-place rename (`InlineText`) is saved when its screen goes away.
- Positive-only guardrails from SPEC.md section 9 still apply (no streaks, overdue, red, guilt copy).

## Web app (`docs/app/`, GitHub Pages `/focusStart/app/`)
- Installable PWA, phone first. Owner's choices: data on each device (localStorage, no server, no
  account), moved by file (Export/Import, same format as `data.json`) or the QR page's "Add to
  StepTask app". v1 = My Day, Upcoming, Lists, tags, repeat, Completed (N), undo, Notes tab with
  markdown, History, celebrations. **Not in v1: Focus, Pomodoro** (also no Print, backgrounds).
  A task's title opens the task page (`editor.js`) instead of Focus.
- No build step: plain ES modules + vendored htm/Preact standalone (`vendor/preact-htm.js`,
  licences in `vendor/LICENSES.txt`). Tests: `node --test "docs/app/test/*.test.mjs"` (quoted
  glob; a directory argument fails). `tests/test_web_parity.py` runs `docs/app/test/roundtrip.mjs`
  so Python and JS read/write each other's data identically.
- **`js/core/` mirrors `app/core/`** (one module per Python file; `service.js` = `service.py`).
  A behaviour change in one core must be made in the other. Records stay plain objects with
  Python's `extra` keys at top level, so unknown keys survive both ways. Settings the desktop owns
  (window, pomodoro, background) ride along untouched; a desktop import keeps its own
  (`Store.DEVICE_SETTINGS`). Imports must have `tasks` and `lists` arrays (any `{}` would wipe).
- Store: `steptask.data` + daily `steptask.backup.YYYY-MM-DD` (14), import keeps
  `steptask.before-import` ("Bring back"). Newer schema = read-only.
- **`sw.js`: bump `VERSION` on every change to any app file** (and add new files to `FILES`),
  or installed copies keep the old ones. It isn't registered on localhost unless the URL has
  `?sw`; unregister it after testing or it serves stale files.
- Phone quirks: iOS opens the keyboard only for focus given during the tap (`keepKeyboard()`
  focuses a hidden proxy first); inputs are 16 px on coarse pointers (no zoom). Touch reorder =
  hold 350 ms, then drag (`reorder.js`); mouse = drag past 6 px.
- QR hand-off: `docs/index.html` writes `steptask.inbox` ([{id, text, count}], steps are tab-indented
  lines); the app shows "N tasks from your QR code are ready" and adds them to My Day. A Home
  Screen app on iOS has separate storage, hence Copy + Settings > Paste tasks.
- Same layout rules as desktop: fits 320 px, no truncated task/step text, positive-only copy.

## Open issue
- Owner once saw a task added in Lists also appear in the default list (a real duplicate after
  editing). Not reproduced; data had no duplicates. `addTask` now logs list position/date/tag count
  (no titles) to app.log so a repeat can be traced.
