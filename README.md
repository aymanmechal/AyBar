# AyBar

<img src="assets/icon.png" width="72" align="right" alt="AyBar">

**A light, calm dock that replaces the Windows taskbar.** Your apps, a few useful widgets and Claude in one bar,
with nothing to compile and almost no footprint.

What makes AyBar different:

- **Three modes, one click**: Global, Dev and Jeu (game). Each mode keeps its own bar, widgets and power settings.
- **Boost**: high-performance power plan, Windows Game Mode, chosen background apps closed. Everything goes back
  exactly as it was when you stop it. Automatic in Jeu mode, no admin rights needed.
- **Claude built in**: usage limits of several Claude accounts, and a quick chat right from the dock (through your
  Claude Code login).
- **Widgets that stay out of the way**: weather, calendar, todos, timer, system, sound, network… Compact tiles with
  fixed widths, so nothing shifts when values change.
- **Zero native dependencies**: plain Electron. Win32 calls go through a small helper compiled on the spot by the C#
  compiler that ships with Windows.
- **Light**: under 1 % CPU when idle, and it sleeps in games and full screen.

Its signature colour is **Iris**, the violet-to-blue of the icon: it is the accent of the default style (also Liquid
Glass and Solid), and you can pick another one in Settings.

> **En bref** : AyBar remplace la barre des tâches Windows par un dock léger et soigné. Trois modes (Global, Dev,
> Jeu), un Boost réversible pour les jeux, Claude intégré (limites et chat rapide), des widgets compacts, aucune
> dépendance native à compiler.

### How it talks to Windows

On first launch, the C# code embedded in `helper.ps1` / `system.ps1` is compiled into `aybar-native.exe` with the
C# compiler that ships with Windows (.NET Framework 4), cached in `%APPDATA%\aybar\bin`. If that fails, AyBar falls
back to running the PowerShell scripts (`AYBAR_POWERSHELL=1` forces it).

## Resource usage

Measured on Windows 11 (private memory, like Task Manager; CPU as a share of the whole processor):

| State | CPU | RAM |
|---|---|---|
| Idle, bar visible | ~0.6–1 % | ~85 MB |
| Eco mode (auto on ≤ 8 GB PCs or on battery) | ~0.2 % | ~70 MB |
| Fullscreen game / bar hidden / session locked | ~0.1 % | trimmed |

Simulated mode on Linux (Xvfb, software rendering, 30 s idle, all Electron processes, one core = 100 %), measured
2026-11-29: bar visible ~2.5–5 % (was ~23–26 % before the gauges stopped animating every small change), bar hidden
~1.2 %. These figures only compare versions; the Windows numbers above were not re-measured.

When the bar is hidden (fullscreen app, auto-hide) or the session is locked, AyBar sleeps: widget timers and
animations pause, processes drop to below-normal priority, and unused memory is handed back to Windows.
Alarms (timer, Pomodoro, reminders) keep running.

## Getting started

```powershell
npm install
npm start
```

To quit: **Settings (gear icon) → Quit AyBar**, or the AyBar icon in the system tray.
The Windows taskbar comes back exactly as it was.

### Developing on Linux / macOS (simulated mode)

Outside Windows, AyBar runs in **simulated mode**: `src/main/platform/fake-helper.js` replaces the Win32 helper and
answers with fake data (a few windows, sound, network, drives, music). Nothing on the system is touched. This is for
working on the interface and catching JS errors; the real Windows behaviour is checked by the CI.

```bash
npm install
npm start              # dock in simulated mode (if Electron complains about the sandbox: npx electron . --no-sandbox)
npm run check          # lint + architecture + smoke test with screenshots (in /tmp/aybar-smoke)
```

`AYBAR_FAKE=1` forces simulated mode on Windows too.

### CI

`.github/workflows/ci.yml` runs on every push: `npm run check` on Linux (simulated) and on a real Windows
runner (native host, taskbar, AppBar), plus a direct check of the native commands (compiled host and PowerShell fallback), and the mouse test `ui-test.py` on Windows (in CI it runs with reserved
space off, because the GitHub runner moves the dock above its own reserved band). Screenshots and logs are attached to each run: `gh run download <id>`.

If the app is killed abruptly and the Windows taskbar stays hidden:

```powershell
npm run restore-taskbar
```

## Installer

```powershell
npm run dist      # dist/AyBar-Setup-<version>.exe (one-click, per-user, no admin rights)
```

- Installs to `%LOCALAPPDATA%\Programs\AyBar`, adds Desktop and Start menu shortcuts, starts with Windows
  (can be turned off in Settings). Installing a newer version on top keeps all settings and data (`%APPDATA%\aybar`).
- The installer and uninstaller close AyBar cleanly (`AyBar.exe --quit`) so the Windows taskbar always comes back;
  uninstalling also removes the startup entry.
- Not code-signed: Windows SmartScreen shows a warning on first run (More info → Run anyway).
- The installed app and `npm start` share the same data folder and single-instance lock: quit the installed
  AyBar before running `npm start`.

### Automatic updates (ready, off by default)

Updates use `electron-updater` with GitHub Releases (`build.publish` in `package.json`). To turn them on:
create the public releases repository, set `"aybarUpdates": true` in `package.json`, bump `version`, then run
`npm run release` with a `GH_TOKEN`. Installed copies check every 4 h (never while a game is running), download
only the changed blocks in the background, and install from Settings → Update, or on the next exit.

## Features

- Dock with compact tiles of fixed width (nothing shifts when values change), Lucide icons,
  8 styles (Glass, Liquid Glass, Solid, Midnight, Pop, Catppuccin, Terminal, Clay), each in light and dark,
  Auto / Light / Dark mode (Auto follows the Windows system theme live), accent colour (Iris or the style's own), 3 sizes, bottom or top, pill or full width
- **Reserved space** (Windows AppBar, like the macOS Dock): maximized windows stop above the dock
- **Expands with a maximized window**: the pill becomes a full-width bar (Windows apps on the left, system items on the right, other widgets centered on screen), and shrinks back when nothing is maximized (option)
- **Auto-hide**: click the bottom-right corner (like "Show desktop"), press Ctrl+Alt+B or use the right-click menu. Maximized apps get the whole screen; touch the bottom edge to reveal the dock, click the corner again to pin it.
  The corner can show the desktop instead (Settings → Right corner: Lock / Desktop)
- **Keyboard**: Ctrl+Alt+Space gives the dock the keyboard (← → or Tab to choose, Enter to open, Esc to go back)
- **Backup**: Settings → Data exports or imports settings, todos, notes and events as one JSON file
- **Undo**: deleting a todo or an event shows an "Annuler" bar for 5 s; force quit and quit ask first
- **Full screen** (videos, games, F11): the dock slides away and comes back when the mouse touches the screen edge,
  then hides again when the mouse leaves. Detection uses the Windows full-screen state, so overlays
  (Snipping Tool, popups) and maximized windows no longer hide it. Browser full screen (YouTube) is detected too
- Windows taskbar **hidden**, **auto-hidden** or **visible** (restored on exit, even after a crash)
- **Several screens**: a compact dock on each extra screen (Start, Search, Task view, Apps, Clock) showing the windows of
  that screen, with its own reserved space and full-screen hiding. Settings → Behaviour. Each screen has its own widget list
  (`widgetsScreens` in config.json; `widgetsSecondary` until the screen gets its own), and Customize → « Copier la barre de… »
  copies another screen's list. Test on one screen: `AYBAR_FAKE_SECONDARY=1` (or `2` for three screens) shows simulated secondary docks at the top.
- Widgets: Start, Search, **Task view**, Apps **& folders**, Weather, **Claude**, CPU, RAM, **Storage (all drives)**, Battery,
  **Focus / Timer / Stopwatch** (one tile), **Todos**, Notes, **Agenda**, Clock & **calendar**, Show desktop, Separator, Settings,
  **System corner** (hidden icons `^`, keyboard language, network, sound, notifications), Sound / Mic / Network / Now playing
  as separate tiles, **Recycle bin**, **Light/dark theme**, **World clocks**, **Active processes** (kill), Screenshot, Clipboard history,
  **Brightness**, **Screen time**, **ChatGPT / Gemini / Cursor limits**, **Day timeline**

Full feature checklist (what a taskbar must do, what is done, what is missing): [docs/CDC.md](docs/CDC.md).

### System corner
- `^` opens the hidden tray icons: left, double, right (app menu) and middle click are forwarded to the app.
- Sound mixer: output device, output / mic / per-app volume (drag, wheel, arrows, mute), live meters. Wheel on the speaker icon = volume.
- Network: Wi-Fi name and signal, live up/down rates, Wi-Fi / Bluetooth / Airplane toggles, IP.
- Language: click to switch to the next keyboard layout.

### Pinned apps and folders
All apps pinned to the Windows taskbar (shortcuts and Store apps) are pinned in AyBar automatically.
**Drag & drop** to reorder, drag an app **up** out of the dock to unpin it, drop a running app among the pins to pin it.
Hovering a running app shows a live preview of each window: click to bring it forward, buttons to **minimize**, **maximize / restore** and close (middle click closes too).
Click on an app: opens it if closed, brings it back if hidden, **minimizes it if it is already in front** (all its windows). Shift+click = new window, Ctrl+click = next window, middle click = new window.
An app asking for attention (new message, finished download...) **bounces** and gets an orange halo until you open it.
Right-click: **recent files** of the app (recent folders for Explorer), private window for browsers, open, new window, pin/unpin, add to a folder, open file location, minimize, close, **Force quit**.
**Drop a file** on an icon to open it with that app; hold it there a moment to bring the app's window forward; drop an .exe / .lnk next to the icons to pin it.
**App folders** live in the apps row, like on the iPhone: **hold an app on another one** to make a folder with both, drop an app on a folder to put it inside (it leaves the pins).
A folder has a **color** (folder panel or right-click > Color), a name, and a grid you can reorder by dragging; drag an app **out of the panel** to put it back in the dock. Deleting a folder puts its apps back where they were.

### Customizing the dock
Right-click the dock > **Customize the dock…** (or Settings): widgets jiggle, **drag** to move, drag **out of the dock** or tap **−** to remove, drag (or click) a widget from the gallery into the dock to add it; size, position, shape and style are right there. **Alt + drag** moves a widget at any time. “Space” and “Separator” widgets group things.

### Claude limits (several accounts)
Session (5 h), weekly, Opus and Sonnet usage of each Claude plan, read from the **Claude Code** login.
Every Claude Code config folder is an account: `~/.claude`, `~/.claude-*`, `CLAUDE_CONFIG_DIR`, or
**Settings → Claude accounts → Add an account** (Claude sign-in in the browser; the account is named after its owner).
Expired tokens are refreshed automatically. Anthropic rate-limits this endpoint, so it is read every 3 min at most,
with back-off on HTTP 429; the last values are kept on disk and shown meanwhile.

### Brightness, screen time, other AI limits, day timeline
- **Brightness**: built-in laptop screen (WMI) and external monitors (DDC/CI, turn it on in the monitor menu). One slider per screen; mouse wheel on the tile changes all of them.
- **Screen time**: every 5 s the app in front gets 5 s. Not counted while the session is locked or after 5 min without mouse or keyboard (except in full screen). Today by app and by hour, plus the last 7 days. Kept 30 days in `screentime.json`.
- **Other AI limits** (one tile each):
  - **ChatGPT**: 5-hour and weekly usage of the ChatGPT plan, read from the session logs of [Codex CLI](https://github.com/openai/codex) (`~/.codex/sessions`, or `CODEX_HOME`). No network call, no token sent.
  - **Gemini**: today's quota (Pro and Flash models), asked to Google with the [Gemini CLI](https://github.com/google-gemini/gemini-cli) login (`~/.gemini/oauth_creds.json`, never modified). Workspace and Code Assist accounts only: since June 2026 Google refuses personal accounts in Gemini CLI.
  - **Cursor**: plan usage for the billing month, asked to cursor.com with the session of the Cursor app (read-only from its `state.vscdb`).
  - Gemini and Cursor are checked at most every 5 minutes.
- **Day timeline**: the day as one bar (events, due todos, Claude resets) with a "now" marker; the panel lists the day in order.

### Calendar
Month grid + day agenda. Local events, todos with a due date, Claude limit resets and Google / Outlook / iCloud
calendars (secret iCal link in Settings, synced every 15 min). Reminder 10 min before timed events.

### Todos
Due date and time (notification), 3 priorities, edit (double-click), filters. The dock tile shows the remaining
count and the next task, which can be ticked right from the dock.

## Testing without looking at the screen

```powershell
$env:AYBAR_SNAPSHOT="$pwd\shot.png"; $env:AYBAR_SNAPSHOT_PANEL="todos"; npm start
```

The app captures the dock (with the panel open) and quits, restoring the Windows taskbar.
Optional: `AYBAR_SNAPSHOT_DELAY` (ms, default 5000), `AYBAR_SNAPSHOT_JS` (JS run before the capture),
`AYBAR_SNAPSHOT_JS2` (JS run after opening the panel), `AYBAR_SNAPSHOT_QUIT=0` to keep the app open.

`npm start -- --quit` closes a running AyBar cleanly.

## Structure

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the layers and their rules.

```
src/main/main.js        Startup and shutdown only
src/main/core/          Base: log, config (+ change events), shared state, bus, timers, proc (commands off the main thread)
src/main/platform/      Windows bridge: native host / PowerShell helpers, taskbar, shortcuts (.lnk)
src/main/dock/          The dock window: screens, AppBar, fullscreen, mouse, maximized mode, theme, sleep
src/main/features/      One folder per feature, each declares its own IPC channels (apps, claude, calendar, system)
src/main/app/           Tray icon, updates
src/main/preload.js     Secure API exposed to the renderer (window.ay)
src/renderer/js/core/   Renderer core in 7 modules (base, perf, pointer, panel, dock, edit, app), loaded in order
src/renderer/js/widgets One file per widget family
src/renderer/styles/    tokens + base, dock, panel, edit, perf CSS, and one file per style in themes/
scripts/check-arch.js   IPC / exports / layers / process-launch checks
scripts/smoke.js        Launches the app, captures the dock and the main panels, fails on any logged error
```

`npm run check` = lint + architecture check + smoke test. Run it before every release.

## Adding a widget

```js
AY.register({
  id: 'mywidget', name: 'My widget', category: 'Productivity', tip: 'Tooltip',
  render(el, ctx) { el.innerHTML = '…'; return () => { /* cleanup */ }; },
  panel(p, ctx) { p.innerHTML = '…'; },   // optional: panel opened on click
});
```

Then add the script to `src/renderer/index.html`.

Config: `%APPDATA%\aybar\config.json` · Log: `%APPDATA%\aybar\aybar.log`
