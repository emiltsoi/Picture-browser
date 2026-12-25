# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.6.0] - 2026-12-25

Color & orientation accuracy, on-demand EXIF Photo Info, and daily workflow glue.

### Added
- **On-demand EXIF Photo Info drawer (`I`)**: parses EXIF/ICC headers on demand via `exifr` (`file:read-exif` IPC) with zero folder-scan overhead, showing focal length, aperture, shutter speed, ISO, camera, lens, exposure bias, date taken, color profile (e.g. Display P3 / Adobe RGB / sRGB), and file details
- **Recent folders**: persists the last 10 opened folders across `File → Open Recent`, a Path Bar history popover, and the empty state
- **Clipboard, OS Reveal & Native Drag-Out**: selection-safe `Ctrl+C` Copy Image (EXIF-rotated via `sharp`), Copy File Path, Reveal in Explorer (`shell.showItemInFolder`), and synchronous native file drag-out (`webContents.startDrag`) from viewer and filmstrip
- **Safe file operations**: validated inline Rename (`F2`, preserving extensions and blocking overwrites/illegal/reserved names) and recoverable Move to Trash (`Del` via `shell.trashItem`) with smooth selection advance
- **Frosted right-click Context Menu & toasts**: viewport-clamped context menu on viewer stage and filmstrip thumbnails with confirmation toast feedback
- **Viewer position indicator & fast filtering**: persistent `1 / N` counter in the viewer status bar (visible when the sidebar is collapsed), `/` shortcut to expand and focus the filename filter, and sidebar-focused typeahead (`dsc_`) with auto-clearing prefix badge

### Fixed
- **EXIF orientation & ICC color profile fidelity**: switched preview and thumbnail decoding to `sharp` (`.rotate()`, `withoutEnlargement: true`, `.keepIccProfile()`, `.jpeg()`) with logged `nativeImage` fallback for formats libvips doesn't decode (e.g. BMP) and `asarUnpack` for packaged builds — eliminating Display P3 / Adobe RGB saturation shifts on preview → original hot-swap and preventing small-image upscaling
- **Post-rotation dimensions**: `electron/scan.ts` now swaps `width`/`height` for EXIF orientations 5–8; bumped disk cache keys (`v2|`) and metadata snapshot (`metadata-cache-v2.json`) so stale pre-rotation/untagged cache entries refresh cleanly
- **Wasted warming on small images**: `previewWarmOrder` now skips images `<= 2560px` that are served directly as originals

## [1.5.0] - 2026-12-25

UI & UX modernization release: layered dark theme spectrum, integrated dark Windows title bar, compact single-row icon toolbar, floating viewer HUD, and richer browsing controls — with all existing keyboard shortcuts preserved.

### Added
- **Three built-in dark themes**: switch between **Obsidian** (default cool studio dark), **Darkroom** (zero-chroma carbon + warm amber), and **Mid-Gray** (exposure-neutral studio gray), persisted across restarts with theme-synced Windows title bar colors
- **Integrated dark Windows title bar**: `titleBarStyle: 'hidden'` + `titleBarOverlay` paired with a draggable 32px title bar that auto-hides in fullscreen and picture mode
- **Resizable & collapsible sidebar**: drag the right-edge handle (`220–480px`, persisted) or collapse the filmstrip from the toolbar without entering picture mode
- **Quick filename filter**: filter the current folder by filename right from the sidebar header, composing cleanly with tag filters
- **Floating frosted-glass Viewer HUD**: bottom-right Zoom pill (`-` / live zoom `%` / `+` / `Fit` / transparency checkerboard toggle for PNG/WebP/SVG) and hover-revealed prev/next edge chevrons
- **True zoom-at-cursor on double-click**: double-clicking toggles between fit and 100% centered on the clicked image coordinate in both normal and picture mode
- **Clickable tag chips & drag-over overlay**: click any tag in the viewer status bar to toggle filtering directly; dragging files or folders over the window shows a translucent drop overlay; empty states include direct `Open Folder` and `Open Image` actions

### Changed
- **Compact 48px single-row toolbar (`lucide-react`)**: unified Path Bar with inline Open / Browse / Open Picture / Refresh buttons, compact Sort / Fit / Thumbnail controls, theme switcher, and hotkey tooltips
- **Modernized filmstrip, status bar & modals**: borderless thumbnail cards with left accent selection rail (replacing the neon glow), custom 6px dark scrollbars, tabular monospace metadata (`--font-mono`), compact 32px viewer status strip, frosted modal backdrop with motion-safe entrance, `<kbd>` keycap grid in `HelpDialog`, segmented pills + custom toggle switches in `SlideshowConfig`, and segmented `AND | OR` pills + search icon/clear + focus ring in `TagFilter`

## [1.4.7] - 2026-12-25

Performance, resource allocation, and architecture simplification release.

### Performance
- **Zero-blocking, zero-copy cache serving**: identity-keyed local disk-cache hits in `pbthumb://` and `pbprev://` now bypass the CPU decode scheduler completely and stream zero-copy `Uint8Array` views instead of copying full JPEG buffers
- **No Phase A → Phase B reload churn**: sentinel (`v=0&sz=0`) and unversioned protocol responses emit `no-store` instead of `immutable`, and the viewer preserves the hydrated preview URL on Phase B arrival while still reloading on subsequent on-disk edits
- **Faster startup and cold scans**: deferred initial cache cleanup by 30 seconds so cold boot doesn't contend with first paint; parallelized preview cache eviction (concurrency 32); reused Phase B file stats in Phase C dimension reads with bounded concurrency; dropped redundant `fs.access` before reading `_tags.json`
- **O(1) decode scheduler**: replaced linear scans and per-dequeue sorting with immediate interactive dispatch and head-indexed FIFO queues
- **Bounded warming and prefetch**: capped `previewWarmOrder` to a 150-item horizon with signature deduplication; capped `useNeighborPrefetch` to a 64-entry LRU set with automatic continuation when decode slots free up
- **Smoother UI and large-folder streaming**: `requestAnimationFrame`-driven DOM panning in picture mode (eliminating per-pixel `App` re-renders); range-gated `Sidebar` scroll updates without a hidden duplicate list under skeletons; cached name-sort path order to skip O(N log N) `Intl.Collator` re-sorts across metadata batches; O(1) pre-indexed tag `Set` filtering; referentially stable `useImageNavigation` callbacks and memoized `Toolbar`; throttled cursor auto-hide

### Fixed
- **Preview warmer concurrency and memo cliff**: removed the dead drain loop that stole semaphore wakeups from `acquire()`, guarded against stale-generation submissions after wakeup, skipped sentinel `(0, 0)` entries, and replaced the 5,000-entry `memo.clear()` wipe with oldest-entry eviction
- **Metadata cache**: promoted LRU recency on hit, avoided allocating temporary `Object.entries` arrays on load, and switched flush scheduling to trailing debounce
- **Single-instance startup & shell guards**: gated `app.whenReady()` inside the single-instance lock, validated `directoryPath` types on IPC handlers, and guarded `pendingAssociationPath` after initial consumption
- **Viewer & slideshow correctness**: aborted cancelled hot-swap original preloads, cancelled both outer and inner `requestAnimationFrame` IDs on slideshow transitions, fixed `stopAtEnd` / `!loop` termination in shuffle mode, fixed drag-to-pinch pointer handoff, and replaced the hardcoded `calc(100vh - 180px)` `fit-height` rule with real stage height

### Changed
- Extracted shared `electron/disk-cache.ts` (memoized `ensureDir` with `ENOENT` recovery, inflight thumbnail deduplication, reused joint-thumbnail cache keys) and `src/components/SlideshowTransition.tsx`
- Unified mouse drag, touch drag, and pinch zoom on Pointer Events (removing `onMouseDown` and always-on global mouse listeners)
- Shared IPC contract types in `src/types.ts` directly from `electron/types.ts`; removed dead `bg=2` protocol path, redundant `readValidPreview`, unused `selectedImageUrl`, and dead/duplicate CSS rules

## [1.4.6] - 2026-12-25

Hotfix — **v1.4.5 could not load any folder at all** and should not be used.

### Fixed
- **`directory:load` returned the bare images array on the success path** while the renderer expected the new discriminated `{ ok, images }` shape — so every load was treated as a failure. The round-4 wave changed both sides of the contract but not the wire between them: unit tests mocked both ends in the new shape, `ipcMain.handle` is untyped, and the pre-release smoke test was accidentally run against the previously installed binary, so nothing caught it. The handler now carries an explicit `DirectoryLoadResult` return-type annotation — the mismatch is a compile error from here on — and the preload boundary casts were brought in line with the real contract

## [1.4.5] - 2026-12-25

The review-round release: file watching, shell hardening, error fidelity, cache and warming throughput — plus test coverage of the composition core (60% → 76% lines). **Broken: see 1.4.6.**

### Added
- **File watching**: the loaded folder is watched (debounced, best-effort) and reloads itself when it changes on disk — same-folder reloads keep content on screen and preserve the selection by path; events during an in-flight load coalesce into one trailing reload
- **Edit menu** (cut/copy/paste/select-all) so the standard accelerators work in the renderer's inputs
- **Content-security policy** on the renderer document
- **Discriminated directory-load errors**: the banner now reports why a load failed ("not a directory", "permission denied") instead of a generic message
- **Benchmark npm scripts** (`bench:dataset`, `bench:scan`, `bench:thumbs`, `bench:decode`, `bench:e2e`)

### Fixed
- **Cache keys normalised for Windows**: case and separator variants of the same file collapsed to one cache entry and one decode across thumbnails, previews and the metadata cache
- **Cache caps enforced during the session**, not only at startup; thumbnail cleanup runs at bounded concurrency instead of an unbounded fan-out
- **Warming throughput**: generations submit to the scheduler in bounded batches instead of one at a time, and existence checks are memoised per content identity so re-walks cost nothing
- **Metadata cache**: snapshot keys normalised on load as well as write; the quit-time flush and the debounced flush can no longer clobber each other's temp file
- **Association opens no longer dropped**: paths arriving before the renderer's listener attaches are parked and handed over by the first `get-initial-path` call; `initialFilePath` clears after first use
- **Tag index shape validated** before reaching the renderer; a hand-edited `_tags.json` with a wrong shape is ignored with a log instead of poisoning the filter UI
- **Metadata stream now carries mimeType and isAnimated**, so animated originals are recognised without a second pass
- **Neighbor prefetch**: bounded to four in-flight decodes (the prefetch URL is byte-identical to the display URL and rides the interactive lane), measured against the real viewer stage instead of the window, and cleared when the folder changes
- **Touch pan**: one-finger drag pans an overflowing image; the grab cursor only shows while the image can actually pan
- **Error banner** sits above the viewer info bar; **thumbnail tag rows** no longer clip at small sizes; **filled toolbar buttons** meet WCAG AA contrast on the darker accent
- **Benchmarks tell the truth**: the cold scan phase runs in a child process (the old in-process "cold" run was a warm number), the e2e userData directory is wiped between runs, and the dataset weight note matches measurement
- **Warming memo completes on success**: a generated preview now updates the existence memo — previously every post-navigation re-walk re-submitted generations for exactly the files warming itself produced; failed generations deliberately retry next walk
- **Renderer crash-loop guard**: crash recovery caps at three reloads per minute — a renderer that crashes deterministically no longer loops forever
- **Zero-coverage cores tested**: `App.tsx` composition and the viewer transform gain real tests — boot, keyboard ownership, drop-to-open, touch pan, pinch, cursor affordance

### Changed
- CI gains a concurrency group and a timeout; the renderer build and coverage were already gated
- Planning documents closed out; UI plan checkboxes synced with verified reality

## [1.4.4] - 2026-12-25

Hardening release — fifteen correctness fixes from an independent code review, plus tooling that makes the next review redundant.

### Fixed
- **Sidebar scroll lock**: the filmstrip re-centered on the selection in response to *any* scroll — you literally could not scroll away from the current image. It now re-centers only when the selection actually changes
- **Status invisible in picture mode**: the error banner and slideshow indicator layered underneath the picture-mode stage; both now sit on a proper notification rung of the z-index scale
- **Zombie slideshow**: emptying the image list stopped the timer but left the "Slideshow playing" indicator running forever
- **One corrupt tag index took the whole folder down with it** — tag data now fails independently of the folder load
- **Hotkeys fired inside selects and on modified combos**: Ctrl+F typeahead, arrow keys in dropdowns, and Alt/Ctrl/Meta combinations no longer trigger navigation or the slideshow
- **Files at drive roots opened the wrong folder**: the parent of `C:\photo.jpg` resolved drive-*relative* instead of to `C:\` — and the test suite was verifying a copy of the logic rather than the real thing
- **Replaced files kept showing stale bytes** for the rest of the session: original-image URLs now carry content identity like the cache tiers do
- **Crash-corrupted caches**: a mid-write crash left truncated JPEGs that then served as valid cache hits. All cache writes are atomic now, undecodable files no longer poison the thumbnail cache, and zero-length entries self-heal
- **Metadata cache lost the last seconds of work on quit** and a failed flush was never retried; quit now flushes pending entries exactly once
- **Decode scheduler lane leak**: synchronously-throwing tasks leaked their lane permanently — enough of them silently starved thumbnails and warming
- **Stuck spinner on memory-cached images**: the loading-state reset could fire *after* the load event, leaving the spinner up and dimensions zeroed forever
- **"No images loaded" lies**: filters that exclude everything now say so — with a Clear filters button — instead of claiming no folder is open
- **Descending sorts reversed ties**: equal-sized files appeared backwards
- **Modal close dropped focus to `<body>`**, stranding keyboard users; focus now returns to whatever had it before the dialog opened

### Tooling
- **Tests are typechecked now** — wiring that in surfaced 28 latent type errors, all fixed
- **CI runs the production build** and **measures coverage** (baseline: 58% statements, report as artifact; no thresholds to game)
- Copied-implementation tests rewired to import the real modules; a phantom test file describing a nonexistent function was deleted
- Stale planning documents closed out

## [1.4.3] - 2026-12-24

UX overhaul release — fifteen cold-read findings addressed, from broken promises to missing affordances.

### Added
- **Drag-and-drop opening**: dropping a folder or image anywhere in the window opens it — the hint in the empty state finally tells the truth
- **Session persistence**: window size/position/maximized state, last opened folder, sort field and direction, thumbnail size, and fit mode all survive restarts; launching the app picks up where you left off
- **Native menu bar** (File / View / Help, press Alt) with an About dialog reporting the running version; the window title now shows the current file or folder
- **"Open with" support**: the installer registers image type associations, and the app ships with a real icon instead of the Electron default
- **Double-click zoom** toggle, wheel-pan while zoomed (Shift+wheel pans horizontally), pinch-zoom capture, and a zoom percentage readout
- **Slideshow feedback**: a quiet "Slideshow playing" pill while running, a "paused" flash when stopped, and the cursor auto-hides after 2.5s of stillness in fullscreen, picture mode, and slideshow
- **Version display** in the help dialog
- PageUp/PageDown navigation, F1/? for help, Enter in the path bar opens the typed folder, and browse dialogs start in the current folder

### Fixed
- **Trackpad over-skipping**: wheel navigation now accumulates gestures instead of firing per raw event — one flick is one flip
- **Pan reset on every zoom step**: zoom-into-a-corner works now
- **Hotkeys firing behind open dialogs**: Space no longer toggles the slideshow invisibly while a modal is open, and Escape follows a sane priority order (modal → slideshow → fullscreen → picture mode)
- **Refresh silently wiped active tag filters**, and a failed folder load destroyed your current session — failures now report without destroying state
- **Corrupt/undecodable images looked like a blank viewer** — load errors surface in the viewer itself, the error banner is dismissable, and the skeleton grid no longer renders on top of stale thumbnails
- **Filmstrip re-centering on every keypress**, tag collisions on shared basenames, and invisible active tag filters (the Tags button now shows a badge)
- **Slide transitions contradicted reverse navigation** — they now mirror the actual direction of travel, even for shuffle and reverse-order playback
- **"0 B / Unknown" placeholder lies**: grid cards show streaming shimmer until real metadata arrives
- A transition duration can no longer be configured to outlast its slide interval

### Changed
- Thumbnail list uses proper listbox/option semantics with live position announcements; sort direction shows an arrow glyph; help content documents the actual current feature set

## [1.4.2] - 2026-12-23

Network-drive performance release. Measured over real SMB (`\\localhost` loopback exercises the full protocol stack) on the 1000-image 24MP benchmark album.

### Fixed
- **Idle preview warming never actually worked**: it was gated on a UI mode that is off in normal browsing, and its pacing mechanism (requestIdleCallback) barely fires in a static viewer. Warming now runs in the main process at real speed — measured ~4 previews/sec sustained, so a cold album becomes a warm album within minutes of browsing (previously: approximately never)
- Cache hits no longer stat the original file: thumbnail/preview URLs carry the scan-observed content identity, so serving a cached image requires zero filesystem roundtrips on the source. On network drives every stat is a network roundtrip — warm browsing used to pay several per navigation
- Browsed files are no longer read twice over the network: generating a screen-size preview now derives the filmstrip thumbnail from the same decode in one pass

### Measured (loopback SMB, before → after)
- Cold machine-gun navigation: 380ms → 188ms mean
- Warm machine-gun navigation: 70ms → 20ms p50
- Idle warming throughput: ~0 → 116 previews in 30s

Note: loopback measurements cannot include network latency — on real drives the roundtrip elimination matters more than these numbers suggest.

## [1.4.1] - 2026-12-23

### Added
- Zooming into detail no longer blanks the viewer: the original preloads in the background and hot-swaps in over the preview when ready
- Preview cache disk usage is now capped (4GB) with LRU eviction — previously unbounded, potentially tens of gigabytes on large libraries
- Continuous integration: typecheck, lint, and tests run on every push

### Changed
- Warming requests for undecodable images no longer stream megabytes of original bytes pointlessly

## [1.4.0] - 2026-12-23

### Added
- Screen-size preview cache: 2560px JPEG renditions, disk-cached per file content, used for fit-mode browsing — measured ~6x cheaper decode than full originals. Originals are still used automatically for animated images, SVG, actual-size view, deep zoom, extreme-aspect images, and images small enough not to need a preview
- Neighbor prefetching (±2 images) through the preview cache, so navigating onto a prefetched image is typically instant
- Idle-time background preview warming, ordered by distance from the current position — albums quietly become fast while you browse
- Priority-aware decode scheduler in the main process: the image being viewed always preempts thumbnail and warming work
- Persistent metadata cache: image dimensions survive restarts, so resolution sorting is correct within milliseconds of opening a repeat-visited folder
- Benchmark harnesses (`scripts/bench/`) with a synthetic 1000-image 24MP dataset for repeatable performance measurement

### Changed
- Directory loading is now streaming: the file list appears immediately after readdir while stats and dimensions fill in progressively
- Scan stats are gathered at high concurrency instead of serialized batches of 20 — large difference on network shares
- Thumbnails are generated at one canonical size regardless of the UI size selection — changing thumbnail size no longer regenerates the cache
- Name sorting reuses a single collator — measured 21x faster per comparison pass

### Performance
Measured on a 1000-image album of 24MP JPEGs (end-to-end, real application):
- Next-photo navigation: 188ms → 10ms mean (225ms → 9ms p50)
- Resolution sort correct after opening a folder: 508ms → 10.4ms
- 1000-item name sort: 4.3ms → 0.2ms

## [1.3.0] - 2026-12-23

### Added
- Skeleton loading placeholder in the main viewer while images load
- On-disk thumbnail cache integrated into thumbnail generation for much faster repeat browsing
- Comprehensive vitest + Testing Library suite (167 tests) covering hooks, utilities, Electron scanning, and thumbnail caching
- eslint flat config with `lint` and `typecheck` npm scripts

### Fixed
- Resolution information now populates progressively in background batches, fixing the missing resolution data without the directory-scan performance regression on image-heavy albums
- Reduced unnecessary re-renders via memoized thumbnail items and computed viewer styles

### Changed
- Major internal refactor: renderer logic extracted from the monolithic `App.tsx` into focused hooks (`useDirectory`, `useImageLoader`, `useImageNavigation`, `useViewerTransform`)
- Electron main process split into `scan`, `thumbnail-cache`, and `file-types` modules; preload consolidated into a single `preload.cts`
- Toolbar controls grouped with visual separators

## [1.2.1] - 2026-07-23

### Fixed
- Keyboard shortcuts going stale after tag filtering
- Slideshow `stopAtEnd` behavior

### Changed
- Deduplicated shared utilities (format, zoom, image, mime) across main and renderer processes
- Extracted `useFocusTrap` hook and applied it to dialogs
- Removed dead code and unused IPC APIs (`toDataUrl`, `loadDimensions`)
- Thumbnail disk cache now cleans up entries older than 30 days

## [1.2.0] - 2026-06-19

### Fixed
- Tag filter navigation now uses the filtered image list instead of the full album
- Tag filter performance by preloading thumbnails of filtered-list neighbors
- Help dialog now correctly shows Space as the slideshow toggle key
- Slideshow transitions: image distortion during transitions, animation jumping, crossfade black flicker, and zoom sizing now use actual viewer dimensions
- Directory now reloads when the sort field or direction changes

## [1.1.0] - 2026-06-19

### Added
- Slideshow mode with configurable interval, play order (forward/reverse/shuffle), transitions (none/crossfade/slide), loop, and stop-at-end options
- Tag filtering with AND/OR matching, backed by a per-folder tag index
- Design tokens and refreshed CSS

### Fixed
- Stale image dimensions when switching between images
- Thumbnail sidebar scrollbar accuracy

### Changed
- Refactored monolithic `App.tsx` into extracted components and custom hooks, with accessibility improvements
- Performance: batch directory scanning to avoid I/O overwhelm
- Performance: `file://` URLs instead of base64 for WebP images
- Performance: image URL caching

## [1.0.2] - 2026-05-21

### Fixed
- Fit screen mode now scales up small images to fill the viewport (previously only shrank large images)
- Thumbnail sidebar scrollbar now accurately reflects file list position

### Changed
- Removed `content-visibility: auto` from thumbnail cards for accurate scroll calculations

## [1.0.1] - 2026-05-21

### Fixed
- Application no longer crashes on startup when opened via file association on Windows
- File association support for Windows, macOS, and Linux
- Single instance lock to prevent multiple app windows
- Fixed temporal dead zone error causing "Cannot access 'We' before initialization" error
- Fixed toolbar layout squashing at small window sizes
- Added responsive CSS for better mobile/small screen support
- Added macOS `open-file` event handling for file associations

### Added
- Unit tests for file association handling
- `getInitialFilePath()` and `onFileOpenedFromAssociation()` IPC methods
- Cross-platform file association support (Windows, macOS, Linux)

### Changed
- Improved toolbar responsiveness with flexbox wrapping
- Reduced default element sizes for better small-screen experience
- Added media queries for 1100px, 800px, and 600px breakpoints

## [1.0.0] - 2026-05-20

### Added
- Initial release
- Browse local image folders and Windows network share paths
- Open a single picture and automatically browse the rest of its folder
- Thumbnail sidebar with selected-picture auto-centering
- Sort by name, file size, resolution, or modified date
- Fullscreen mode
- Picture mode for distraction-free viewing
- Fit modes: actual size, fit width, fit height, fit screen, and custom zoom
- Ctrl + mouse wheel zoom
- Mouse drag panning for oversized images
- Keyboard navigation
- Dark UI optimized for image viewing
- Windows x64 installer build support
- Vitest unit test suite