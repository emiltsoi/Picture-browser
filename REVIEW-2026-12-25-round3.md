# Review round 3 — Picture Browser v1.4.4

Date: 2026-12-25 · Baseline: round-2 head 3567ba7 · Head: 8 new commits through the watcher wave
Method: full diff of the 8 new commits (21 files, +909/−88), re-read of every changed source file, fresh runs of test/typecheck/lint/coverage, per-file coverage recomputed from `coverage/lcov.info`.

## State of play

8 commits: filesystem watching landed end-to-end (new `electron/watcher.ts`, main-process arming, preload channel, renderer subscription with coalescing and selection preservation), neighbor prefetch now mirrors the viewer's display decision, the focus trap queries its cycle live, zero-valued content identity is versioned, the filmstrip re-centers on geometry change with the coupled effects merged, same-folder reloads keep content on screen, and folder loads show a loading state instead of the cold-start copy. Suite: **357 tests pass** (36 files, 7.34 s), typecheck clean across three tsconfigs, lint clean. Overall line coverage **60%** (930/1546).

## Round-2 findings — status

### Fixed and verified

| Finding | Commit | Verification |
| --- | --- | --- |
| No file watching (top open priority) | 39c84b1 | `electron/watcher.ts`: single watcher, 500 ms trailing debounce, error → self-unwatch, unsupported filesystems fall back silently; `main.ts` arms on successful `directory:load` and unwatches on `before-quit`; `preload.cts` exposes `onDirectoryChanged`; `useDirectory` subscribes with latest-value refs, coalesces events during in-flight loads into one trailing reload, and preserves the selection by path |
| Same-folder reloads flash skeletons / reset scroll | a918c98 | `contentStale` distinguishes a different-folder load from a same-folder reload; sidebar keeps content visible and truthful during reloads |
| Cold-start copy shown during a folder load | 72d3d0a | `emptyState: 'loading'` with "Loading folder…" copy; `folder-empty` no longer gated on `!isLoading` |
| Filmstrip misses re-center on geometry change; coupled effects | 6a5db46 | centering key is `selectedIndex:rowStep:rowHeight`; one effect, no declaration-order coupling; hide/disrupt invalidates the key |
| Focus trap snapshots focusable list; disabled not excluded | e0b89e4 | selector excludes `:not([disabled])` and the query runs fresh at every Tab press |
| mtime-0 / zero-byte files lose URL versioning | ca89de7 | `urls.ts` uses `!= null` for both `v` and `sz` |
| Preload fetches preview while viewer displays original | c68b63e | new `useNeighborPrefetch` mirrors `getDisplayUrl` with the live fit/zoom state; dedup keyed on URL so a flipped display decision re-prefetches |
| Loader test harness dead args | 811b9b0 | prefetch args removed from `useImageLoader`, prop type widened |

### Dispositions still standing (not re-raised)

Slideshow behind modals and the Space-at-end flash are by design; the rename retry budget is accepted; the stale-installers finding is overtaken; the zero-coverage framing (App.tsx and useViewerTransform.ts are the real gap; main.tsx and ErrorBoundary.tsx are noise) stands.

### Still open (unchanged since round 1 or 2)

- **Warming serialised** one item at a time; one existence stat per item per navigation.
- **Neighbor prefetch at interactive tier** bypasses the scheduler lane cap.
- **Cache caps enforced only at startup**; thumbnail cleanup stats every entry with unbounded concurrency.
- **Cache keys not normalised** for Windows case, separators, long paths, mapped drives.
- **Shell surface**: no Edit menu, no navigation guard, no unhandled-rejection/crash handling, no `setAppUserModelId`.
- **In-flight dedup**: previews keyed by path not content identity; thumbnails have none.
- **Error fidelity**: `directory:load` still collapses failures to `null`; `_tags.json` still unvalidated; `MetadataResult` still omits `resolution`/`mimeType`/`isAnimated`.
- **`initialFilePath` never cleared**; association messages dropped when the renderer isn't listening; `second-instance` drops the path when no window exists.
- **Product surface**: EXIF/ICC/orientation, extra formats, file operations, tag-index editing, filename search, rotation, multi-select, grid view, resizable sidebar, keyboard zoom, updater, tray, scan progress/cancel.
- **Papercuts**: touch one-finger pan, `fit-height` magic 180px, error-banner overlap with the info bar, thumbnail tag clipping, toolbar button contrast, grab cursor when not pannable, dead CSS, cursor hiding over open dialogs.
- **Test hygiene**: `warming.test.ts` still burns real timers (~750 ms/test, most of the 7.34 s wall clock); `App.tsx` (241 lines) and `useViewerTransform.ts` (152) still at zero coverage.
- **CI and benches**: single OS, no concurrency group or timeout; bench cold/warm labels and dataset weight still wrong; no npm scripts for benches.

## New findings from this wave

1. **The watcher's debounce timer is not `unref()`d.** A pending 500 ms timer keeps the main-process event loop alive for that instant after the last event. Harmless in Electron (the process lives anyway), but inconsistent with the metadata cache's deliberate `unref()` — one line for symmetry.
2. **`useNeighborPrefetch`'s URL set grows unbounded across the session.** Every prefetch ever made stays in `preloadedUrlsRef`; across a long browsing session on a large album that is thousands of URL strings. The old path-keyed set had the same shape; now it is URL-keyed so it also never releases entries for images whose display decision flipped.
3. **The prefetch stage-size guess overestimates the viewer stage.** `getPreloadUrl` substitutes `window.innerWidth/innerHeight` for the measured stage; the window includes toolbar and sidebar, so borderline fit-width/height images can still prefetch the wrong variant. Documented in the hook's comment as an accepted approximation; worth measuring once a stage ref is available at that level.
4. **The watcher is top-level only.** `fs.watch` without `recursive` ignores subdirectory changes. Correct for the flat-folder model the app assumes, but a folder with subfolders will silently miss them; the comment should say so, or watching should recurse.
5. **Watcher arming is load-success-only by design, and correct** — a failed load keeps the previous folder watched. Verified that every entry point (browse dialog, open-image dialog, file association, drag-drop, watcher reload) routes through `loadDirectory`, so no path leaves the folder unwatched.
6. **Coalescing edge is handled, but worth a test**: an event arriving during an in-flight load of a *different* folder sets the pending flag, and the trailing reload then targets `loadedDirectoryPathRef` — the folder that will be loaded next, not the in-flight one. The logic is right; `tests/unit/use-directory.test.ts` grew by 148 lines but the cross-folder event case is the one to confirm exists.

## Coverage picture (measured, 60% overall lines)

Changed modules: `watcher.ts` 89%, `useDirectory.ts` 78%, `useFocusTrap.ts` 91%, `useNeighborPrefetch.ts` 88%, `urls.ts` 100%, `Sidebar.tsx` 100%, `useImageLoader.ts` 89%. Still zero: `App.tsx` (241 lines) and `useViewerTransform.ts` (152) — the composition root and the largest hook remain the only real testing gap, per the standing disposition.

## Priorities for the next round

1. **Warming throughput**: batch scheduler submissions instead of awaiting each item; memoise existence checks per session; give prefetch its own tier or flag so it stops bypassing the lane cap.
2. **Cache hygiene**: normalise keys for Windows; enforce caps during the session; bound thumbnail cleanup concurrency; add thumbnail in-flight dedup.
3. **Tests for `App.tsx` and `useViewerTransform.ts`** — keyboard map, modal guard, drop handling, title sync, zoom/pan/wheel; the two zero-coverage cores.
4. **Shell surface**: Edit menu, navigation guard, unhandled-rejection and crash handling, `setAppUserModelId`.
5. **Error fidelity**: discriminated `directory:load` result; shape-validated `_tags.json`; refresh `resolution`/`mimeType`/`isAnimated` in the metadata phase.
6. **Product surface in value order**: EXIF/orientation and correct cache encoding, rotation, filename search, file operations, updater.
7. **Papercuts**: touch pan, measured fit-height, banner overlap, thumbnail clipping, toolbar contrast.
8. **Small hygiene from this wave**: `unref()` the watcher debounce; bound or clear the prefetch URL set; recurse or document the watcher's flat-folder assumption; fake timers in `warming.test.ts`; CI concurrency and timeout; bench labels and npm scripts.