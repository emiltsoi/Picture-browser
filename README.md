# Picture Browser

![Version](https://img.shields.io/badge/version-1.4.0-blue)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

Picture Browser is a desktop image viewer built with Electron, React, TypeScript, and Vite. It is designed for fast local browsing, Windows network shares, thumbnail navigation, fullscreen viewing, and precise zoom/pan control.

## Features

- Browse local image folders and Windows network share paths
- Open a single picture and automatically browse the rest of its folder
- Thumbnail sidebar with selected-picture auto-centering
- Sort by name, file size, resolution, or modified date
- Ascending and descending sorting
- Fullscreen mode
- Picture mode for distraction-free viewing
- Fit modes: actual size, fit width, fit height, fit screen (scales images to fill the viewport), and custom zoom
- Ctrl + mouse wheel zoom
- Mouse drag panning for oversized images
- Clamped picture-mode panning so the image stops at its edges
- Keyboard navigation for quick browsing
- Slideshow mode with configurable interval, play order (forward/reverse/shuffle), and transitions (crossfade/slide)
- Tag filtering with AND/OR matching for folders with a tag index
- On-disk thumbnail cache for fast repeat browsing
- Dark UI optimized for image viewing
- Windows x64 installer build support through electron-builder

## Supported formats

- JPG / JPEG
- PNG
- GIF
- WebP
- BMP
- SVG
- TIFF / TIF

Animated GIF and animated WebP files are displayed through Chromium's native image rendering.

## Requirements

- Windows, macOS, or Linux for development
- Node.js 20 or newer recommended
- npm

The packaged installer target currently configured in this repository is Windows x64.

## Installation

Install dependencies:

```bash
npm install
```

## Development

Run the app in development mode:

```bash
npm run dev
```

This starts the Vite renderer dev server and launches Electron against it.

## Build

Compile the renderer and Electron main process:

```bash
npm run build
```

## Package for Windows

Build a Windows x64 NSIS installer:

```bash
npm run dist:win
```

The generated installer is written to:

```text
release/
```

The installer is unsigned unless a signing certificate is configured for electron-builder.

## Usage

- Enter a local folder path, for example `C:\Pictures`
- Enter a Windows network path, for example `\\server\share\photos`
- Use `Browse` to choose a folder with the native directory picker
- Use `Open Picture` to choose one image file and browse from its folder
- Click thumbnails to switch images
- Use the fit selector to change how images are displayed

## Keyboard and mouse controls

| Control | Action |
| --- | --- |
| Left Arrow | Previous image |
| Right Arrow | Next image |
| Home | First image |
| End | Last image |
| F | Toggle fullscreen |
| P | Toggle picture mode |
| Space | Start / stop slideshow |
| Esc | Exit picture mode or close help |
| 1 | Actual size |
| 2 | Fit width |
| 3 | Fit height |
| 4 | Fit screen |
| Mouse wheel | Previous / next image |
| Ctrl + Mouse wheel | Zoom in / out |
| Left click + drag | Pan oversized image |

## Project structure

```text
electron/              Electron main process and preload bridge
src/                   React renderer source
tests/                 Vitest unit and component tests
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
| `npm run preview` | Preview the Vite renderer build |
| `npm run dist:win` | Build the Windows x64 installer |
| `npm run dist:mac` | Build the macOS dmg (requires macOS) |
| `npm run dist:linux` | Build the Linux AppImage/deb (requires Linux) |

## GitHub Releases

This project uses GitHub Releases for distribution. Each release includes:

- **Windows**: `Picture Browser Setup {version}.exe` - NSIS installer for Windows x64
- **macOS**: `.dmg` disk image (when built on macOS)
- **Linux**: `.AppImage` and `.deb` packages (when built on Linux)

### Release Workflow

1. Update version in `package.json`
2. Update `CHANGELOG.md` with changes since last release
3. Commit changes: `git add -A && git commit -m "Release v{version}"`
4. Create and push tag: `git tag v{version} && git push origin v{version}`
5. Build the installer manually (see below), create a GitHub Release for the tag, and attach the installer

### Manual Release Build

```bash
# Windows
npm run dist:win

# macOS (requires macOS)
npm run dist:mac

# Linux (requires Linux)
npm run dist:linux
```

## Notes

- Vite is configured with `base: './'` so packaged Electron builds can load renderer assets correctly from `file://`.
- The preload bridge exposes filesystem and window operations through `window.pictureBrowserAPI`.
- Source images are not modified by the app.
