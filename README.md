# Picture Browser

![Version](https://img.shields.io/badge/version-1.6.0-blue)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

Picture Browser is a fast desktop image viewer built with Electron, React, TypeScript, and Vite. It is designed for quick browsing of large local folders and Windows network shares, with disk-cached previews, background warming, thumbnail navigation, fullscreen viewing, and precise zoom/pan control.

![Picture Browser — Obsidian theme](docs/screenshots/obsidian.png)

## Screenshots

| Darkroom theme (warm amber on neutral carbon) | Mid-Gray theme & Controls overlay |
| --- | --- |
| ![Picture Browser — Darkroom theme](docs/screenshots/darkroom.png) | ![Picture Browser — Controls overlay](docs/screenshots/controls-midgray.png) |

## Download

Grab the latest installer from [GitHub Releases](https://github.com/emiltsoi/Picture-browser/releases):

- **Windows**: `Picture Browser Setup {version}.exe` — NSIS installer for Windows x64. Registers image file associations so Picture Browser appears in the "Open with" menu (it does not hijack your existing defaults).
- **macOS / Linux**: buildable from source (see below); no prebuilt artifacts currently.

## Features

**Performance**

- Screen-size preview cache powered by `sharp` (libvips): 2560px renditions with EXIF auto-rotation, preserved ICC color profiles (Display P3 / Adobe RGB), and no upscaling of small images; originals are used automatically for animated images, SVG, actual-size view, and deep zoom
- Neighbor prefetching (bounded LRU with automatic slot resumption) plus bounded-horizon background warming (skipping small `<= 2560px` originals) — albums become fast while you browse without stalling on huge folders
- Zero-roundtrip, zero-copy cache serving: disk-cached images serve straight from local disk without waiting behind CPU decode lanes or touching the source filesystem
- On-disk thumbnail, preview, and LRU metadata caches with deferred startup cleanup and parallel eviction
- Priority-aware O(1) decode scheduling: the image you're looking at preempts background work
- Range-gated virtualized filmstrip scrolling and `requestAnimationFrame`-driven picture-mode panning

**Browsing**

- Browse local folders and Windows network share paths (`\\server\share\photos`) with live folder watching
- Drag and drop a folder or image anywhere to open it, with a live full-window drop overlay
- Open a single picture and automatically browse the rest of its folder
- Resizable, collapsible thumbnail sidebar with virtualization, quick filename filtering (`/`), sidebar-focused typeahead, auto-scroll to selection, and live metadata streaming
- Recent folders in the File menu, path bar history popover, and empty state
- Right-click context menu & daily file actions: copy image (`Ctrl+C`, EXIF-rotated), copy file path, reveal in Explorer, validated rename (`F2`), recoverable Move to Trash (`Del`), and native drag-out to other apps
- Sort by name, file size, resolution, or modified date, ascending/descending
- Tag filtering with AND/OR matching and clickable tag chips in the viewer status bar
- Session persistence: window position, theme, sidebar width/collapse state, last folder, sort order, thumbnail size, and fit mode all survive restarts

**Viewing**

- Fullscreen and distraction-free picture mode
- Three built-in dark themes (**Obsidian**, **Darkroom**, and **Mid-Gray**) with an integrated dark Windows title bar and custom thin dark scrollbars
- Fit modes: actual size, fit width, fit height, fit screen, and custom zoom with a floating frosted-glass Zoom HUD and transparency checkerboard toggle for PNG/WebP/SVG
- Ctrl+wheel zoom, true double-click zoom-at-cursor, pinch zoom, hover-revealed prev/next edge chevrons, wheel/Shift+wheel panning while zoomed, unified mouse and touch drag panning with edge clamping
- Zooming into detail hot-swaps the preview for the full original without blanking the viewer
- Slideshow with configurable interval, order (forward/reverse/shuffle), direction-aware transitions (crossfade/slide), an on-screen state indicator, and cursor auto-hide
- On-demand **Photo Info (`I`)** drawer displaying EXIF camera, lens, focal length, aperture, shutter speed, ISO, exposure bias, date taken, color profile, and file details
- Viewer status bar with persistent position counter (`1 / N`) even when the sidebar is collapsed
- Actionable empty state and inline load error feedback

**Integration**

- Integrated dark Windows title bar with compact single-row icon toolbar (`lucide-react`)
- Native menu bar (File / Edit / View / Help) with About dialog
- Window title shows the current file or folder
- Keyboard-first navigation with a modernized `<kbd>` keycap help overlay (F1 or ?)

## Supported formats

- JPG / JPEG
- PNG
- GIF
- WebP
- BMP
- SVG
- TIFF / TIF

Animated GIF and animated WebP files are displayed through Chromium's native image rendering.

## Usage

- Type or paste a folder path and press Enter — local (`C:\Pictures`) or network (`\\server\share\photos`)
- Drag and drop a folder or image anywhere into the window
- Use File → Open Folder / Open Image, or the toolbar buttons
- Right-click an image in Explorer → Open with → Picture Browser (after installing)
- Click thumbnails to switch images; the filmstrip follows your position

## Keyboard and mouse controls

| Control | Action |
| --- | --- |
| Left / Right Arrow or PageUp / PageDown | Previous / next image |
| Home / End | First / last image |
| F | Toggle fullscreen |
| P | Toggle picture mode |
| Space | Start / pause slideshow |
| Esc | Stop slideshow, exit fullscreen, or exit picture mode |
| 1 / 2 / 3 / 4 | Actual size / fit width / fit height / fit screen |
| I | Toggle Photo Info (EXIF metadata) drawer |
| / | Expand sidebar and focus filename filter |
| Ctrl + C | Copy image to clipboard (EXIF-rotated) |
| F2 | Rename current image |
| Del | Move current image to Trash / Recycle Bin |
| Right-click | Open image actions context menu |
| F1 or ? | Help overlay |
| Mouse wheel | Previous / next image (pans when zoomed in) |
| Ctrl + mouse wheel | Zoom in / out |
| Shift + mouse wheel | Pan horizontally when zoomed in |
| Double-click | Toggle zoom at cursor |
| Left click + drag or one-finger drag | Pan oversized image |
| Pinch | Zoom |

## Development

### Requirements

- Node.js 20 or newer recommended
- npm

### Setup

```bash
npm install
npm run dev
```

This starts the Vite renderer dev server and launches Electron against it.

### Build and test

```bash
npm run build      # typecheck + renderer + main-process compile
npm run test:run   # vitest suite (500+ tests)
npm run lint       # eslint
```

CI runs typecheck, lint, and the test suite on every push.

### Package

```bash
npm run dist:win     # Windows x64 NSIS installer -> release/
npm run dist:mac     # macOS dmg (requires macOS)
npm run dist:linux   # Linux AppImage/deb (requires Linux)
```

The installer is unsigned unless a signing certificate is configured for electron-builder.

## Project structure

```text
electron/              Electron main process: scan, caches, protocols, warming, watcher, menu
src/                   React renderer source
tests/                 Vitest unit and component tests
scripts/               Benchmark harnesses and asset generators
dist/                  Generated renderer build output
dist-electron/         Generated Electron build output
release/               Generated installer/package output
```

Generated folders such as `node_modules`, `dist`, `dist-electron`, and `release` should not be committed.

## Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start Electron in development mode |
| `npm run build` | Build renderer and Electron main process |
| `npm run build:renderer` | Build the Vite renderer |
| `npm run build:electron` | Compile Electron TypeScript |
| `npm run typecheck` | Type-check renderer and Electron TypeScript |
| `npm run lint` | Run eslint |
| `npm run test` | Run the vitest suite in watch mode |
| `npm run test:run` | Run the vitest suite once |
| `npm run test:coverage` | Run the suite with v8 coverage (report in `coverage/`) |
| `npm run bench:dataset` | Generate the synthetic benchmark album into `bench-data/` |
| `npm run bench:scan` | Phased directory-load pipeline, cold (child process) vs warm |
| `npm run bench:thumbs` | Thumbnail generation latency and throughput |
| `npm run bench:decode` | Full-original decode latency over the pbimg protocol |
| `npm run bench:e2e` | End-to-end navigation latency over CDP against the built app |
| `npm run preview` | Preview the Vite renderer build |
| `npm run dist:win` | Build the Windows x64 installer |
| `npm run dist:mac` | Build the macOS dmg (requires macOS) |
| `npm run dist:linux` | Build the Linux AppImage/deb (requires Linux) |

## Release workflow

1. Update version in `package.json` and `package-lock.json`
2. Update `CHANGELOG.md` with changes since the last release
3. Commit: `git add -A && git commit -m "Release v{version}"`
4. Tag and push: `git tag -a v{version} -m "v{version}" && git push && git push origin v{version}`
5. Build the installer, **install it, and smoke-test the installed binary** (`node bench-data/shipcheck.cjs` — first image must render and navigation must be in the single-digit ms range), then create a GitHub Release for the tag and attach the installer

The smoke test in step 5 is not optional, and it must run against the *newly installed* binary — the probe launches whatever is installed, so running it before the install silently validates the *previous* release. v1.4.5 shipped completely unable to load a folder because the IPC contract across the untyped preload boundary drifted in ways unit tests cannot see; the installed-binary smoke test is the only gate that covers that class.

## Notes

- Vite is configured with `base: './'` so packaged Electron builds can load renderer assets correctly from `file://`.
- The preload bridge exposes filesystem and window operations through `window.pictureBrowserAPI`.
- Source images are never modified by the app.
