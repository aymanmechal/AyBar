<p align="center">
  <img src="assets/logo.svg" width="96" alt="">
  <br><br>
  <img src="assets/wordmark.svg" height="44" alt="AyBar">
</p>

<p align="center"><b>Your whole desktop, in one calm bar.</b><br>
A light dock for Windows: your apps, your widgets and your AI tools one click away, and almost nothing on the CPU.</p>

<p align="center"><a href="#install">Install</a> · <a href="#what-you-get">Features</a> · <a href="#privacy">Privacy</a> · <a href="#faq">FAQ</a> · <a href="#en-bref">En bref</a></p>

<p align="center"><img src="docs/img/hero.png" width="900" alt="The AyBar dock with the Now playing panel open"></p>

## What you get

<table>
<tr>
<td width="50%" valign="top">

### Three modes, one click
**Global**, **Dev** and **Jeu** (game). Each mode keeps its own bar, its own widgets and its own power settings.
Switch from Settings, from a right-click on the dock or from the tray icon.

### Boost
High-performance power plan, Windows Game Mode, and the background apps you chose closed.
Stop it and everything goes back exactly as it was. Automatic in Jeu mode, no admin rights.

</td>
<td width="50%" valign="top"><img src="docs/img/settings.png" alt="Settings: modes, styles, accent"></td>
</tr>
<tr>
<td valign="top"><img src="docs/img/gemini.png" alt="Gemini tile, tool not installed yet"></td>
<td valign="top">

### AI tools, built in
Usage limits of **Claude** (several accounts), **ChatGPT**, **Gemini** and **Cursor**, each on its own tile,
and a quick Claude chat right from the dock.
Missing a tool? **Install it in one click** (Claude Code, Gemini CLI, Codex CLI, Cursor), no admin rights.

</td>
</tr>
<tr>
<td valign="top">

### Media and Discord voice
**Now playing** with artwork, seek bar and controls for whatever plays on the PC.
**Discord voice**: who is in the channel, who is talking, mute, deafen, per-person volume, leave, without opening Discord.

### Notes that never get lost
Saved as you type, with a plain `notes.md` copy on disk. They survive a crash or a forced shutdown.

</td>
<td valign="top"><img src="docs/img/media.png" alt="Now playing panel"></td>
</tr>
<tr>
<td valign="top"><img src="docs/img/bluetooth.png" alt="Bluetooth devices with their battery level"></td>
<td valign="top">

### Everything from the system corner
Sound mixer per app, network with live rates, **Bluetooth** devices (connect, battery level), Wi-Fi and airplane
toggles, hidden tray icons, keyboard language, notifications.

### Several screens
A compact dock on every extra screen, with the windows of that screen and its own widget list.

</td>
</tr>
<tr>
<td valign="top">

### Yours, in a few seconds
Right-click the dock → **Customize**: drag widgets in, out and around. 8 styles in light and dark, 3 sizes,
bottom or top, pill or full width. The signature colour is **Iris**, the violet-to-blue of the logo.

</td>
<td valign="top"><img src="docs/img/notes.png" alt="Notes panel"></td>
</tr>
</table>

## Calm by design

AyBar is built to stay out of the way. Measured on Windows 11 (private memory, like Task Manager; CPU as a share of
the whole processor):

| State | CPU | RAM |
|---|---|---|
| Idle, bar visible | ~0.6–1 % | ~85 MB |
| Eco mode (auto on ≤ 8 GB PCs or on battery) | ~0.2 % | ~70 MB |
| Fullscreen game / bar hidden / session locked | ~0.1 % | trimmed |

When the bar is hidden (fullscreen app, auto-hide) or the session is locked, AyBar sleeps: widget timers and
animations pause, processes drop to below-normal priority, and unused memory is handed back to Windows.
Alarms (timer, Pomodoro, reminders) keep running. Nothing animates in a loop while you are not using it.

Simulated mode on Linux (Xvfb, software rendering, 30 s idle, all Electron processes, one core = 100 %), measured
2026-11-29: bar visible ~2.5–5 %, bar hidden ~1.2 %. These figures only compare versions.

## Install

1. Download `AyBar-Setup-<version>.exe` from the [latest release](https://github.com/aymanmechal/AyBar/releases/latest).
2. Run it. One click, per user, **no admin rights**. AyBar starts and greets you with three short steps.
3. That's it. Updates download quietly in the background and install when you are away (never during a game).

To quit: **Settings → Quit AyBar**, or the AyBar icon in the system tray. The Windows taskbar comes back exactly as it was.
Not code-signed yet: Windows SmartScreen may warn on first run (More info → Run anyway).

## Privacy

- **Everything stays on your PC**: settings, todos, notes, events and screen time live in `%APPDATA%\aybar`. No account, no analytics.
- **Secrets are encrypted** with your Windows user key (Discord voice tokens). AI logins are read from the tools' own
  files, never copied or modified.
- The only network calls are the ones a feature needs: weather (Open-Meteo), your iCal links, AI usage limits from each
  provider, and update checks on GitHub.

## FAQ

**Does it replace the Windows taskbar?** Yes. It hides it while AyBar runs (or leaves it visible or auto-hidden, your choice)
and gives it back when AyBar quits, even after a crash (`npm run restore-taskbar` if needed).

**Will it slow down my games?** No. In full screen AyBar sleeps at about 0.1 % CPU, and Boost can free up more power.

**Do I need to install anything else?** No. No runtime, no driver, nothing to compile.

**Can I go back?** Uninstall from Windows Settings like any app. Your taskbar is restored and the startup entry removed.

<a id="en-bref"></a>

> **En bref** : AyBar, c'est tout ton bureau dans une barre calme. Elle remplace la barre des tâches Windows par un dock
> léger et soigné : trois modes (Global, Dev, Jeu), un Boost réversible pour les jeux, les limites de Claude, ChatGPT,
> Gemini et Cursor (outils installables en un clic), la musique en cours, le vocal Discord, des notes qui ne se perdent
> jamais, le Bluetooth, plusieurs écrans. Tout reste sur ton PC, les secrets sont chiffrés, et elle dort quand tu joues.
> Installation en un clic, sans droits administrateur.

<p align="center"><img src="docs/img/about.png" width="300" alt="About AyBar, at the bottom of Settings"></p>

---

## Everything it does

- Dock with compact tiles of fixed width (nothing shifts when values change),
  8 styles (Glass, Liquid Glass, Solid, Midnight, Pop, Catppuccin, Terminal, Clay), each in light and dark,
  Auto / Light / Dark mode (Auto follows the Windows system theme live), accent colour (Iris or the style's own), 3 sizes, bottom or top, pill or full width
- **Reserved space** (Windows AppBar): maximized windows stop above the dock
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
**App folders** live in the apps row: **hold an app on another one** to make a folder with both, drop an app on a folder to put it inside (it leaves the pins).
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

## For developers

### Getting started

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

### How it talks to Windows

On first launch, the C# code embedded in `helper.ps1` / `system.ps1` is compiled into `aybar-native.exe` with the
C# compiler that ships with Windows (.NET Framework 4), cached in `%APPDATA%\aybar\bin`. If that fails, AyBar falls
back to running the PowerShell scripts (`AYBAR_POWERSHELL=1` forces it).


### Building the installer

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

#### Automatic updates

Updates use `electron-updater` with GitHub Releases (`build.publish` in `package.json`). To turn them on:
create the public releases repository, set `"aybarUpdates": true` in `package.json`, bump `version`, then run
`npm run release` with a `GH_TOKEN`. Installed copies check every 4 h (never while a game is running), download
only the changed blocks in the background, and install from Settings → Update, or on the next exit.

### Testing without looking at the screen

```powershell
$env:AYBAR_SNAPSHOT="$pwd\shot.png"; $env:AYBAR_SNAPSHOT_PANEL="todos"; npm start
```

The app captures the dock (with the panel open) and quits, restoring the Windows taskbar.
Optional: `AYBAR_SNAPSHOT_DELAY` (ms, default 5000), `AYBAR_SNAPSHOT_JS` (JS run before the capture),
`AYBAR_SNAPSHOT_JS2` (JS run after opening the panel), `AYBAR_SNAPSHOT_QUIT=0` to keep the app open.

`npm start -- --quit` closes a running AyBar cleanly.

### Structure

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

### Adding a widget

```js
AY.register({
  id: 'mywidget', name: 'My widget', category: 'Productivity', tip: 'Tooltip',
  render(el, ctx) { el.innerHTML = '…'; return () => { /* cleanup */ }; },
  panel(p, ctx) { p.innerHTML = '…'; },   // optional: panel opened on click
});
```

Then add the script to `src/renderer/index.html`.

Config: `%APPDATA%\aybar\config.json` · Log: `%APPDATA%\aybar\aybar.log`

### Brand

Name, voice, colours, motion and logo rules: [docs/BRAND.md](docs/BRAND.md). Logo files are generated by
`scripts/brand-assets.py`.
