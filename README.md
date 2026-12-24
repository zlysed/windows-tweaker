# Windows Tweaker

A frosted-glass companion app for Windows, macOS and Linux with an interactive snow simulation. On Windows 10 and 11 it also offers a small set of reversible, per-user tweaks. On the Mac it is called **Mac Tweaker**, on Linux **Linux Tweaker**.

## Features

- **Snow engine** – canvas particle physics with four flake shapes, gravity, drag, wind gusts, flake-to-flake collisions, cursor repulsion that reacts to mouse speed, a drifting snow layer you can sweep up or roll into snowballs that burst, and an on/off switch in the title bar. Every control applies live and is saved.
- **Dashboard** – Windows version, processor, memory, uptime and the tweaks that are currently on.
- **Appearance** – dark and light theme, accent color, glass blur and transparency, animations (affects this app only).
- **Windows tweaks** – dark mode for apps and Windows, transparency effects, taskbar alignment (Windows 11), file extensions, hidden files, Explorer start location, clock seconds.
- **Startup apps** – enable or disable per-user entries with the same switch Task Manager uses. Machine-wide entries are shown read-only.
- **Power plan** – switch between installed plans and restore the previous one.
- **Settings** – start with Windows, start minimized or maximized, window memory, start page, performance options, reset.

## Screenshots

_Add your screenshots to `docs/screenshots/` and link them here._

| Dashboard | Snow engine | Windows tweaks |
| --- | --- | --- |
| _placeholder_ | _placeholder_ | _placeholder_ |

## Download

Get the files from this repository's **Releases** page:

| File | Use |
| --- | --- |
| `Windows-Tweaker-1.1.0-Setup.exe` | Installer with Start menu and desktop shortcuts |
| `Windows-Tweaker-1.1.0-Portable.exe` | Runs without installation. Settings are still stored in `%APPDATA%\Windows Tweaker`. |

### Linux

`Linux-Tweaker-1.1.0-Linux-x86_64.AppImage` runs on Linux x86_64. Get it from the [Linux release](https://github.com/zlysed/windows-tweaker/releases/tag/v.1.1.0-linux). It contains the snow engine, dashboard, appearance and settings. Windows tweaks are not part of it.

```bash
chmod +x Linux-Tweaker-1.1.0-Linux-x86_64.AppImage
./Linux-Tweaker-1.1.0-Linux-x86_64.AppImage
```

The Linux version lives in the [`linux` branch](https://github.com/zlysed/windows-tweaker/tree/linux). Build it there on Linux with `npm ci && npm run dist:linux`.

### macOS

`Mac-Tweaker-1.1.0-Universal.dmg` runs on Apple silicon and Intel Macs. Get it from the [Mac release](https://github.com/zlysed/windows-tweaker/releases/tag/v.1.1.0-mac). It contains the snow engine, dashboard, appearance and settings. Windows tweaks are not part of it.

1. Open the DMG and drag **Mac Tweaker** into **Applications**.
2. The app is not notarized by Apple, so macOS blocks the first start. Try to open it once, then go to **System Settings → Privacy & Security** and choose **Open Anyway**.

The Mac version lives in the [`mac` branch](https://github.com/zlysed/windows-tweaker/tree/mac). Build it there on a Mac with `npm ci && npm run dist:mac`.

## Installation

1. Run the Setup file and choose an installation folder.
2. The builds are **not code-signed**, so Windows SmartScreen may warn you. Choose **More info → Run anyway** only if you downloaded the file from the official Releases page.

Before uninstalling, use **Windows Tweaks → Restore all changes** if you want your previous Windows settings back. Uninstalling does not undo tweaks.

## System requirements

- Windows 10 or 11, 64-bit (x64)
- macOS 13 or newer, Apple silicon or Intel
- Linux x86_64
- No administrator rights needed for a per-user installation

## Safety and privacy

- Writes only to the current user (`HKCU`) from a fixed allow-list, and only after a confirmation dialog.
- The previous value is saved to `%APPDATA%\Windows Tweaker\windows-backup.json` before anything is changed.
- Does not touch Defender, the firewall, UAC or other security features.
- No telemetry, accounts or network requests.
- Context isolation and renderer sandbox on, Node integration off, strict Content Security Policy.

## Known limitations

- Unsigned builds trigger SmartScreen.
- Some tweaks take effect only after reopening File Explorer or signing out. The app does not restart Explorer for you.
- Newer Windows builds may ignore some registry preferences (for example clock seconds).
- Many Modern Standby laptops expose only the Balanced power plan.
- Startup apps from the Microsoft Store and scheduled tasks are not listed. Use Windows Settings for those.
- The snow lives inside the app window, not on the desktop.
- The interface is English only.

## Development

Requires Node.js 22.18 or newer.

```powershell
npm ci
npm start          # build and run
npm test           # unit tests
npm run test:ui    # end-to-end test of the window
npm run dist       # installer + portable EXE in release/
```

On Windows you can also double-click `BUILD-WINDOWS-EXE.bat`.

```text
src/
  main/            Electron main process, settings, Windows functions
  preload/         the only bridge between UI and system
  renderer/        interface, styles and snow engine
  shared/          settings schema and types
build/             icon and installer script
tests/             unit and UI tests
```

## Releasing

Update the version in `package.json` and `CHANGELOG.md`, then push a tag such as `v1.0.0`. GitHub Actions tests, builds and creates a **draft** release with both EXE files and `SHA256SUMS.txt`. Review it and publish it yourself.

## License

[MIT](LICENSE)
