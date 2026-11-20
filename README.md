# AyBar

A smart dock that replaces the Windows taskbar, inspired by [lumabar](https://lumabar.xyz/).
Built with Electron and no native module to compile: Win32 calls go through a persistent PowerShell helper.

## Getting started

```powershell
npm install
npm start
```

To quit: **Settings (gear icon) → Quit AyBar**, or the AyBar icon in the system tray.
The Windows taskbar comes back exactly as it was.

If the app is killed abruptly and the Windows taskbar stays hidden:

```powershell
npm run restore-taskbar
```

## Features

- Dock in **pill** or **full width** layout, at the **bottom** or **top**, 4 styles (Glass, Midnight, White, Black)
- Windows taskbar **hidden**, **auto-hidden** or **visible** (restored when the app closes, even after a crash)
- Dock hidden automatically when an app is in full screen on the main monitor
- Clicks pass through the transparent areas
- Widgets: Start, Search, Apps (pinned + open windows, grouped, context menu), Weather (Open-Meteo, no API key),
  CPU, RAM, Storage, Battery, Pomodoro, Todos, Notes, Clock & calendar, Show desktop, Separator, Settings
- Widgets can be enabled and reordered from Settings

## Structure

```
src/main/main.js        Electron main process: window, IPC, system stats, apps
src/main/helper.ps1     Win32 helper (taskbar, windows, keys) — JSON over stdin/stdout
src/main/native.js      Bridge to the helper
src/main/taskbar.js     Hiding / restoring the Windows taskbar
src/main/preload.js     Secure API exposed to the renderer (window.ay)
src/renderer/js/core.js Widget registry, panels, tooltips, storage
src/renderer/js/widgets One file per widget family
```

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
