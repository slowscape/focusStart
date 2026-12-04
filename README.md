# StepTask

(Formerly FocusStart. On first run the old `%APPDATA%\FocusStart` data folder is moved to
`%APPDATA%\StepTask`.)

A small, local-only Windows to-do app built around task initiation: add a task, spend
2 minutes listing tiny steps, then work through them one at a time. See `SPEC.md`.

## Run (Windows 11)
Double-click `launch.bat`. The first run creates `.venv` and installs PySide6
(~115 MB download, a console window shows progress). Later runs start silently.

Data lives in `%APPDATA%\StepTask\` (`data.json`, `backups\`, `app.log`).
Use another folder (for example OneDrive):

```bat
launch.bat --data-dir "D:\OneDrive\StepTask"
```

If setup ever breaks, delete the `.venv` folder and run `launch.bat` again.
Editing `requirements.txt` also triggers a reinstall on the next launch.

## Run (macOS / Linux, experimental)
Needs Python 3.10+ (macOS: python.org installer; Linux: `python3` and `python3-venv`).

- macOS: double-click `launch.command` (the first time: right-click > Open to allow it).
- Linux, or a Mac terminal: `./launch.sh`

The first run creates `.venv` and installs PySide6, like on Windows. Data lives in
`~/Library/Application Support/StepTask` (macOS) or `~/.local/share/StepTask` (Linux);
`--data-dir` works the same. On some Linux systems Qt also needs `libxcb-cursor0`.

## Web app (phone, or any browser)
https://slowscape.github.io/focusStart/app/ is StepTask as an installable web app: My Day,
Upcoming, Lists, tags, repeat, Notes (with formatting), History and the celebrations. Not in it
(yet): Focus, Pomodoro, Print, backgrounds.

- **Install:** iPhone/iPad: open it in Safari, Share > Add to Home Screen. Android/Chrome/Edge:
  the Install button in the app (or the browser menu). It then opens like an app and works offline.
- **Your data stays on that device** (in the browser's storage). Nothing is sent anywhere. On
  iPhone, install it: Safari may clear storage of sites that aren't on the Home Screen.
- **Moving data:** Settings > Data > Export saves `steptask-data.json`; Import replaces this
  device's data with a file (a copy of what was there is kept: "Bring back"). The desktop app has
  the same: Settings > Move data > Export… / Import… (the file format is the same `data.json`).
- **From a QR code:** after scanning, the checklist page has "Add to StepTask app": open the app
  and tap Add to put those tasks on My Day. On iPhone the Home Screen app keeps its own storage,
  so use Copy there and paste in the app (Settings > Paste tasks).
- Changes on one device don't sync to another; export and import when you switch.

## Tips
- **Quick-add `/list`:** type `/` to pick a list (matching ignores case). Up/Down + Enter or Tab picks;
  a name that doesn't exist yet becomes a new list, spelled exactly as typed. The list chip
  stays until you clear it with its ✕.
- **Add for another day in one click:** type the task, then click Tomorrow or pick a date.
- **Pomodoro:** starts when you press a task's Start arrow. When a break ends, a full-window
  prompt asks whether to continue (Continue, or End Task to stop the timer). Click the time to
  change Focus/Short/Long minutes (applies live). The square button stops and resets it. Turn it
  off in Settings (all tasks) or in Edit task (one task).
- **Tags:** type `#name` when adding a task (several allowed). Manage names and colours in Settings.
- **Edit in place:** click a task's title or a step to change its words. Click a card's edge or its
  ring to open Focus without the timer; the play arrow starts the timer.
- **Reorder:** drag a task's title, a step's text, or a list name. In Upcoming, drop a task among
  another day's tasks to move it to that day.
- **Repeat:** Edit task > Repeat. When you finish it, the next copy is planned automatically.
- **Background:** Settings > Background, pick a folder of pictures.
- **Notes tab:** general notes (first line is the title). Search, pin to top, and tag them. A note
  opens for reading; tap the pencil to edit, Done (or Esc) to stop. Ctrl+N on the Notes tab makes
  a new one; an empty note disappears when you leave it. History is the clock icon by the gear.
- **Formatting (Notes tab, Task Notes, Step Notes):** `**bold**`, `*italic*`, `[text](https://...)`
  links, `---` for a line, `- ` bullets and `[ ] ` checkboxes (tick them while reading). The toolbar
  above the text does the same. Enter continues a bullet or checkbox list; Enter on an empty item
  ends it. Task and Step Notes switch to editing when you click their text.
- **Light/dark:** Settings > Appearance (System, Light or Dark).
- **Send to phone:** the phone icon on My Day (or "Send to phone" in a list's "..." menu) shows a
  QR code. Scan it with the phone's camera: a checklist page opens with your tasks and open
  steps, ticks are remembered on the phone, and it can be added to the home screen. The tasks
  travel inside the link (after the `#`, which browsers never send anywhere); the page
  (`docs/`, GitHub Pages) only unpacks them on the phone. One-way: ticks don't come back.
- **Print:** the printer icon on My Day, or a list's "..." menu, saves a checklist PDF and opens it.
- **Focus:** click any grey segment in the step bar to work on that step next.

## Develop
```bat
.venv\Scripts\python -m pip install -r requirements-dev.txt
.venv\Scripts\python -m pytest
.venv\Scripts\python -m app          # with a console, logs also print here
```
Style override for troubleshooting: `--style Material` (or `Basic`), or set
`FOCUSSTART_STYLE`.

Regenerate assets (stdlib only): `python tools/generate_sounds.py`,
`python tools/generate_images.py` (`--web`: only the web app's icons).

Web app (`docs/app/`, plain ES modules, no build step): tests need Node 18+:
`node --test "docs/app/test/*.test.mjs"` (quote the glob). Preview it by serving `docs/`
(for example `python -m http.server 8765 -d docs`) and opening `http://localhost:8765/app/`.
The service worker stays off on localhost unless the URL has `?sw`.
Icons are a trimmed copy of Microsoft's Fluent UI System Icons (MIT, licence in
`app/assets/fonts/`); rebuild with `tools/subset_icons.py` (needs `fonttools`, see its header).

## Layout
- `app/core/`: pure Python, no Qt (models, store, service, dates, progress, history, pomodoro, printout, phrases, notes, phone). Unit-tested.
- `app/qt/`: thin bridge (backend QObject, keyed list models, sound pool).
- `app/qml/`: UI (FluentWinUI3 style).
- `docs/index.html`: the phone checklist page the QR code opens. `docs/app/`: the web app
  (`js/core/` mirrors `app/core/`, `js/ui/` is the Preact + htm UI, vendored in `vendor/`).
