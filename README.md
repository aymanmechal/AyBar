<img src="assets/logo.svg" width="64" alt="">&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="assets/wordmark-on-dark.svg"><img src="assets/wordmark.svg" height="40" alt="AyBar"></picture>

AyBar replaces the Windows taskbar with a dock: pinned apps and open windows on the left, over 50 widgets to pick from
(clock, sound, network, Bluetooth, todos, notes, media, Discord voice, Claude / ChatGPT / Gemini / Cursor usage limits…),
and a panel behind each one. Made by Ayman.

[Install](#install) · [What it costs](#what-it-costs) · [Privacy](#privacy) · [FAQ](#faq) · [En bref](#en-bref)

<img src="docs/img/hero.png" width="900" alt="The AyBar dock, Now playing panel open, yellow bar under the Now playing tile">

<sub>Every screenshot on this page is a capture of the app in simulated mode (Linux, fake data), taken 2026-12-02 by `scripts/smoke.js`, not a mock-up.</sub>

## What it costs

| Measure | Value | Where and when |
|---|---|---|
| Idle, bar visible | ~0.6–1 % CPU, ~85 MB | Windows 11, private memory as in Task Manager |
| Eco mode (auto on ≤ 8 GB PCs or on battery) | ~0.2 % CPU, ~70 MB | Windows 11 |
| Fullscreen game, bar hidden or session locked | ~0.1 % CPU, memory trimmed | Windows 11 |
| Click on a tile → its panel is on screen | 51 ms at worst over 30 panels | Linux simulated mode, Xvfb, software rendering, 2026-12-02 |
| Memory, all Electron processes | ~210 MB (PSS, 7 processes) | same Linux run, 40 s after start, 2026-12-01 |

The Linux figures are slower and heavier than on Windows (no GPU); they only compare one version with the next.
When the bar is hidden or the session is locked, widget timers stop, processes drop to below-normal priority and
unused memory goes back to Windows. Alarms (timer, Pomodoro, reminders) keep running.
The optional sunrise alarm uses Lueur locally. Keep AyBar and Lueur running and the computer awake:
it cannot wake a sleeping or powered-off PC. A brightness percentage controls the LEDs, not the amount of light reaching your eyes.

## What you get

| | |
|---|---|
| <img src="docs/img/settings.png" width="380" alt="Settings: modes, styles, accent"> | **Modes.** Global, Dev and Jeu each keep their own widgets and power settings. Switch from Settings, a right-click on the dock or the tray icon.<br><br>**Boost.** High-performance power plan, Game Mode, and the background apps you picked closed. Stop it and everything is put back. Automatic in Jeu mode, no admin rights. |
| <img src="docs/img/claude.png" width="380" alt="Claude panel: session and weekly usage limits"> | **AI usage limits.** Claude (several accounts), ChatGPT, Gemini and Cursor, one tile each, plus a Claude chat from the dock. A missing tool (Claude Code, Gemini CLI, Codex CLI, Cursor) installs in one click, without admin rights. |
| <img src="docs/img/media.png" width="380" alt="Now playing panel"> | **Media and Discord voice.** Artwork, seek bar and controls for whatever plays. In a Discord call: who talks, mute, deafen, per-person volume, leave. |
| <img src="docs/img/notes.png" width="380" alt="Notes panel"> | **Notes.** Saved on every keystroke, with a plain `notes.md` copy on disk. The smoke test kills AyBar mid-note and checks nothing is lost. |
| <img src="docs/img/network.png" width="380" alt="Network panel: live rates, Wi-Fi, Bluetooth and airplane toggles"> | **System corner.** Mixer per app, network with live rates, Bluetooth devices with battery, Wi-Fi and airplane toggles, hidden tray icons, keyboard language, notifications. Extra screens get a compact dock with their own windows. |

Default look: the **Ay** style, peach (or ink brown in dark mode) with one coral accent and two bundled fonts.
Eight other styles (Solide, Givre, Eau, Nuit, Pop, Catppuccin, Terminal, Clay), light and dark, 3 sizes, bottom or top. Right-click the dock → **Customize**
to drag widgets in and out.

## Install

1. Download `AyBar-Setup-<version>.exe` from the [latest release](https://github.com/aymanmechal/AyBar/releases/latest).
2. Run it: per user, **no admin rights**. AyBar starts and asks three things (hide the Windows taskbar, which widgets, start with Windows).
3. Updates download in the background and install when you are away, never during a game.

To quit: **Settings → Quit AyBar**, or the AyBar icon in the system tray. The Windows taskbar comes back as it was.
Not code-signed yet: Windows SmartScreen may warn on first run (More info → Run anyway).

## Privacy

- Settings, todos, notes, events and screen time live in `%APPDATA%\aybar`. No account, no analytics.
- Discord voice tokens are encrypted with your Windows user key. AI logins are read from the tools' own
  files. AyBar leaves them alone, except Claude's: when it expires, AyBar renews it.
- AyBar checks GitHub for updates. Other connections depend on the features you use, including:
  - Weather (Open-Meteo and IP-based location via ipwho.is), your iCal links, iCloud calendar sync and contact birthdays.
  - Discord sign-in and avatars, Spotify metadata and artwork, ESPN scores and Cloudflare speed tests.
  - WhatsApp Web, which can stay connected while its panel is hidden.
  - AyBar 2 (« Passer à AyBar 2 »): downloaded from its GitHub releases and checked, only when you click.
  - AI usage limits from each provider and optional tool installation via Node.js/npm.
- AI actions:
  Notes « Mettre au clair » sends the note only when you click it: to Claude Code or Codex if installed, otherwise to
  Google Gemini with your own free key (stored encrypted, never in `config.json`).
  « Relancer la session de 5 h » (off by default) sends « ok » to Claude with Haiku, through Claude Code, each time a 5-hour session ends.
- Settings → Idées et bugs sends nothing by itself: it opens a pre-filled GitHub issue in your browser, which you read and submit.
  For a bug you can attach version, system, screens and recent log errors (user name, PC name, home folder and e-mails masked).
- « Installer Everything » (Everything and Search widgets) downloads the official Everything installer from voidtools.com, only when you click it.

## FAQ

**Does it replace the Windows taskbar?** Yes. It hides it while AyBar runs (or leaves it visible or auto-hidden, your choice)
and gives it back when AyBar quits, even after a crash (`npm run restore-taskbar` if needed).

**Will it slow down my games?** In full screen AyBar sleeps at about 0.1 % CPU, and Boost can free up more power.

**Do I need to install anything else?** No runtime, no driver, nothing to compile.

**Can I go back?** Uninstall from Windows Settings like any app. Your taskbar is restored and the startup entry removed.

<a id="en-bref"></a>

> **En bref** : AyBar remplace la barre des tâches de Windows par un dock : tes apps à gauche, plus de 50 widgets au choix,
> un panneau derrière chacun. Trois modes (Global, Dev, Jeu), un Boost qu'on peut annuler, les limites de Claude, ChatGPT,
> Gemini et Cursor, la musique, le vocal Discord, des notes enregistrées à chaque touche, le Bluetooth, plusieurs écrans.
> Tout reste sur ton PC. Installation sans droits administrateur.

<img src="docs/img/about.png" width="380" alt="About AyBar, at the bottom of Settings">

---

## Everything it does

- Dock with compact tiles of fixed width (nothing shifts when values change),
  8 styles (Givre, Eau, Solide, Nuit, Pop, Catppuccin, Terminal, Clay), each in light and dark,
  Auto / Light / Dark mode (Auto follows the Windows system theme live), accent colour (the style's own, Iris, 9 others, or the main colour of your wallpaper), 3 sizes, bottom or top, pill or full width
- **Right now** tile (« En ce moment »): the one thing that matters at this moment (alarm, volume change, timer, next event, music, late task).
  Its panel takes tasks in plain French: “Dentiste demain 15h” gets its date and its reminder
- **Reacts to the mouse**: apps grow under the pointer, a light follows it, an app's icon hops until its window opens. Can be reduced or turned off, and is off in eco mode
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
  (`widgetsScreens` in config.json; `widgetsSecondary` until the screen gets its own), and Personnaliser la barre → Barres → « Barre d'un autre écran »
  copies another screen's list. Test on one screen: `AYBAR_FAKE_SECONDARY=1` (or `2` for three screens) shows simulated secondary docks at the top.
- Widgets: Start, **Search** (apps and files with Everything, otherwise Windows search), **Task view**, Apps **& folders**, Weather, **Claude**, CPU, RAM, **GPU**, **Storage (all drives)**, Battery,
  **Focus / Timer / Stopwatch** (one tile), **Todos**, Notes, **Agenda**, Clock & **calendar**, Show desktop, Separator, Settings,
  **System corner** (hidden icons `^`, keyboard language, network, sound, notifications), Sound / Mic / Network / Now playing
  as separate tiles, **Recycle bin**, **Light/dark theme**, **World clocks**, **Active processes** (kill), Screenshot, **Clipboard history** (recent texts and images, pin what you reuse),
  **Brightness**, **Cinema mode** (each screen on, dimmed or black, by hand or during a full-screen film), **AirPods** (battery of each bud and the case, connect, optional pause when a bud is removed), **Screen time**, **ChatGPT / Gemini / Cursor limits**, **Day timeline**,
  **Everything file search** ([Everything](https://www.voidtools.com), installed in one click if missing)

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
Right-click: **recent files** of the app (recent folders for Explorer), **run as administrator** (also inside folders and for Store apps that allow it), private window for browsers, open, new window, pin/unpin, add to a folder, open file location, minimize, close, **Force quit**.
**Drop a file** on an icon to open it with that app; hold it there a moment to bring the app's window forward; drop an .exe / .lnk next to the icons to pin it.
**App folders** live in the apps row: **hold an app on another one** to make a folder with both, drop an app on a folder to put it inside (it leaves the pins).
A folder has a **color** (folder panel or right-click > Color), a name, and a grid you can reorder by dragging; drag an app **out of the panel** to put it back in the dock. Deleting a folder puts its apps back where they were.

### Customizing the dock
Right-click the dock > **Personnaliser la barre…** (or Settings): widgets jiggle, **drag** to move, drag **out of the dock** or tap **−** to remove. **Alt + drag** moves a widget at any time. “Space” and “Separator” widgets group things.
The panel has three tabs:
- **Widgets**: the gallery; drag or click a widget to add it.
- **Barres**: the mode (Global, Dev, Jeu, main screen), your saved bars (save, put here, rename, export as `.aybar`, import), the bar of another screen, and what the bar does with a maximized window or a full-screen game. On a secondary screen, it also sets the full-screen bar.
- **Apparence**: size, position, shape, light or dark, style.

Saved bars are also in the right-click menu: the bar shown on this screen is checked.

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

Start with [the current state](CURRENT.md), [the project plan](PLAN.md) and [contributor instructions](AGENTS.md).
Use Node.js 22 as in CI. To check a fresh checkout **without opening a window**:

```powershell
npm ci --ignore-scripts
npm run check:local
```

This runs ESLint, architecture checks and Node unit tests. No `.env` file is needed.
[.env.example](.env.example) lists optional environment variables; set them in the shell, not in a file.

### Running the dock

Use a full install to run Electron. On Windows, quit the installed copy first: both share the same settings.

```powershell
npm ci
npm start
```

To quit: **Settings (gear icon) → Quit AyBar**, or the AyBar icon in the system tray.
The Windows taskbar comes back when AyBar quits.

Linux uses `src/main/platform/linux-helper.js` by default. macOS uses the simulated helper.
`AYBAR_FAKE=1` forces simulation on any platform, but **the dock still opens and can take focus**.
Use CI for screenshots and mouse tests rather than running them on an active desktop.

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

Updates use `electron-updater` with GitHub Releases. For a release, update `version` in `package.json`
and the release notes in `src/renderer/js/changelog.js`. Once CI passes on the target commit, push its
matching `vX.Y.Z` tag. The [release workflow](.github/workflows/release.yml) builds and publishes the packages.
A regular push without a tag runs CI but does not publish an update.

Installed copies check every 4 h (never while a game is running), download only the changed blocks in the
background, and install from Settings → Update, or on the next exit.

### Screenshots (opens a visible window)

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
src/renderer/js/core/   Shared renderer modules, loaded in the order defined in index.html
src/renderer/js/widgets One file per widget family
src/renderer/styles/    tokens + base, dock, panel, edit, perf CSS, and one file per style in themes/
scripts/check-arch.js   IPC / exports / layers / process-launch checks
scripts/unit.js         Node unit tests without a window
scripts/smoke.js        Launches the app, captures the dock and the main panels, fails on any logged error
```

`npm run check` runs `npm run check:local` followed by the visual smoke test. Check CI before every release.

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

Logo files are generated by `scripts/brand-assets.py` (the wordmark is Bricolage Grotesque converted to outlines).
