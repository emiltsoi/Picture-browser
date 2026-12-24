# Review round 2 — Picture Browser v1.4.4

Date: 2026-12-25 · Baseline: round-1 review at commit 9cde1f4 (v1.4.3) · Head: 3567ba7 (v1.4.4)
Method: full diff of the 19 new commits (53 files, +1496/−392), re-read of every changed source file, fresh runs of test/typecheck/lint/coverage, and per-file coverage computed from `coverage/lcov.info`.

## State of play

19 commits addressed 15 of the round-1 correctness findings plus the tooling gaps, and bumped the version to 1.4.4 with a changelog entry. Suite: **334 tests pass** (34 files, 7.30 s), typecheck clean across three tsconfigs (src, electron, tests), lint clean, production build in CI, coverage measured and uploaded as an artifact. Overall line coverage **59%** (867/1476 measured lines).

## Dispositions — working agent, 2026-12-25

Judgments recorded against this review so future rounds do not re-raise them:

- **Stale `release/` installers (new-finding #12): overtaken, not an issue.** The 1.4.4 installer and `latest.yml` were built and shipped at 04:02 on 2026-12-25, after this review's baseline. `release/` is gitignored, so the evidence is on-disk only.
- **Slideshow keeps ticking behind open modals: by design.** Some users want the show to continue while tweaking settings. Not a bug; do not "fix" it.
- **Space-at-end "paused" flash: cosmetic artifact of correct logic.** There is genuinely nothing to play; the flash is honest feedback, not a defect.
- **Rename retry budget (new-finding #1): accepted as-is.** 465 ms worst case inside a background lane is fine; no documentation or bounding needed.
- **Zero-coverage framing:** the real gap is `App.tsx` and `useViewerTransform.ts`. `main.tsx` (10-line bootstrap) and `ErrorBoundary.tsx` (9 lines) are noise on the zero list and need no tests.

## Round-1 findings — status

### Fixed and verified

| Finding | Commit | Verification |
| --- | --- | --- |
| Scheduler lane leak on sync throw | 4f40394 | `scheduler.ts:31-45` wraps `task.run()` in try/catch → `Promise.reject`; lane always settles |
| Sidebar scroll snap-back | 898c66a | `Sidebar.tsx` re-centers only on selection change via `lastCenteredIndexRef`; reads live geometry instead of subscribing to `scrollTop` |
| Indicator/error banner invisible in picture mode | caa4491 | new `--z-notification: 75` rung; picture stage moved to `--z-overlay` (50); banner and indicator at 75; modals still 100 |
| Zombie slideshow on empty list | d4d4c24 | `useSlideshow.ts` calls `onStop` when `imageCount === 0` |
| Tag-index failure kills folder load | c1dd584 | `useDirectory.ts` uses `Promise.allSettled`; index failure warns and continues; new `loadedDirectoryPath` separates input state from loaded state |
| Hotkeys fire in selects / on modified combos | 1a56702 | new `src/utils/keyboard.ts` `shouldIgnoreKeyEvent`; excludes ctrl/alt/meta and `SELECT`; Shift kept for `?` |
| Stale bytes from replaced originals | e3d2f29, 6e26de6 | `getImageFileUrl` carries `v`/`sz`; `pbimg` handler sets `immutable` cache-control when both present |
| Non-atomic cache writes, empty payloads | c8818f9 | new `electron/fs-utils.ts` `writeFileAtomic` (unique tmp + rename retry on EPERM/EEXIST/EBUSY); zero-length reads self-heal by unlink; empty writes skipped; thumbnails check `isEmpty()` and throw instead of caching junk |
| Metadata cache loses last seconds / failed flush never retried | 03f7b23 | `before-quit` intercepts once and flushes pending entries; `dirty` restored on write failure; load merge is non-destructive so session-fresh entries win |
| Window pointer corruption under multi-window | 3f7b7c4 | `closed` handler nulls only when `mainWindow === win` |
| Drive-root parent resolves drive-relative | cf69eb8 | `path.ts` returns `C:\` for drive roots and `\` for filesystem roots; copied tests rewired to the real module |
| Descending sort reverses ties | b8f7438 | sign-negated comparator instead of `reverse()` |
| "No images loaded" lie when filters exclude everything | 8d18752 | distinct status text and three-way empty state with a Clear-filters button |
| Loader reset races the load event | 4a27c42 | render-time reset (adjust-state-during-render) instead of passive effect; initial state derived from `selectedImage` |
| Modal close drops focus to `<body>` | 6f58b70 | `useFocusTrap` saves and restores `document.activeElement`, guarded by `isConnected` |
| Tooling: tests typechecked, CI build, coverage, copied/phantom tests, stale plans | 4bf2f75, 3a46c45 | `tsconfig.test.json` in typecheck; CI runs `npm run build` and `test:coverage` with artifact upload; the three copied-implementation test files now import real modules; `viewer-skeleton.test.ts` deleted; `REFACTOR_PLAN.md` deleted and `UI_IMPROVEMENT_PLAN.md` re-synced with honest checkboxes (including the finding that `--font-mono` is defined but never referenced) |
| Bench windows quantumized by occlusion | 3567ba7 | bench-e2e unthrottled |

### Partially fixed

- **Focus trap**: restoration added, but the focusable list is still snapshotted once on open (dynamic content makes `firstElement`/`lastElement` stale) and disabled buttons are still not excluded from the query.
- **Preload vs display URL mismatch**: the animated/SVG branch now matches the display URL, but when `shouldUseOriginal` is true (small images, actual-size mode, deep zoom) the viewer displays the original while the preload still fetches the preview — guaranteed cache miss in those cases.
- **Slideshow**: empty-list zombie fixed. It still keeps ticking behind open modals and Space-at-end still flashes "paused" — both judged **by design** by the working agent (see Dispositions), not defects.
- **Versioned original URLs**: the `modifiedTime ? … : ''` guard in `urls.ts` still treats mtime `0` as absent, so a zero-mtime file gets an unversioned URL and the stale-bytes risk returns for it.

### Still open (unchanged since round 1)

- **No file watching** — disk changes invisible until manual Refresh; identity caches keep serving old bytes because the renderer holds old `mtime`/`size`.
- **Warming serialised** one item at a time (`warming.ts:43-66`), so scheduler concurrency 6 is unused for background work; one `fs.access` per item per navigation.
- **Neighbor prefetch at interactive tier** bypasses the lane cap (`protocols.ts:118-119` + `scheduler.ts:43-50`).
- **Cache caps enforced only at startup**; thumbnail cleanup stats every entry with unbounded concurrency.
- **Cache keys not normalised** for Windows case/form/long paths; mapped drives and case variants duplicate entries and decodes.
- **Shell surface**: no Edit menu (Ctrl+C/V/X/A dead in inputs), no `setWindowOpenHandler`/`will-navigate` guard, no `unhandledRejection`/`render-process-gone`/crash reporter, no `setAppUserModelId`.
- **In-flight dedup**: previews keyed by path not content identity; thumbnails have none at all (now acknowledged in the `fs-utils` comment).
- **`directory:load` still collapses every failure to `null`**; `tags:read-index` still trusts `JSON.parse` with no shape check; `MetadataResult` still omits `resolution`/`mimeType`/`isAnimated`.
- **`initialFilePath` never cleared**; association messages dropped when the renderer isn't listening; `second-instance` drops the path when no window exists.
- **Product surface**: EXIF/ICC/orientation, extra formats (HEIC/AVIF/RAW/video), file operations, tag-index editing, filename search, rotation, multi-select, grid view, resizable sidebar, keyboard zoom, updater, tray, scan progress/cancel.
- **UI papercuts**: error banner overlaps the info bar; thumbnail tag row clips at small sizes; `fit-height` magic 180px and indicator `bottom: 110px`; touch one-finger pan missing despite help text; toolbar button contrast ~3.7:1; grab cursor when not pannable; dead CSS rules; cursor hides over open dialogs.

## New findings from the new code

1. **`fs-utils.renameWithRetry` waits up to ~465 ms** (15·2ⁿ backoff, 5 attempts) before giving up; on a contended network volume that stall lands inside a decode task. **Accepted as-is by the working agent** — 465 ms worst case in a background lane is fine; no action.
2. **`before-quit` flush is once-only by design** (`quitFlushAttempted`): if the flush fails, quit proceeds and the restored `dirty` flag is never retried until the next session's first write. Documented tradeoff; worth a comment at the call site too.
3. **Thumbnail 404 behavior change**: `getThumbnailJpeg` now throws on undecodable files, so `pbthumb` returns 404 and filmstrip cards show a broken-image state instead of a junk thumbnail. Intentional and arguably better, but the sidebar should render a deliberate "undecodable" placeholder rather than the browser default broken icon.
4. **Sidebar re-center skips when geometry changes under a stable selection**: changing thumbnail size alters `rowStep`/`rowHeight` while `selectedIndex` is unchanged, so the selection can sit out of view after a size change. Re-center on geometry change too, or clamp.
5. **Sidebar effect ordering is declaration-order dependent**: the reset-on-hide effect must run before the centering effect in the same commit. Correct today, fragile under reordering; a single effect with both branches would remove the coupling.
6. **`emptyStateReason` flickers**: `folder-empty` requires `!isLoading`, so an empty folder shows the cold-start "open a folder" copy for the duration of the initial load before swapping to "no supported images".
7. **`.empty-state-action` fallback color** (`#4a9eff`) differs from the `--color-accent` token (`#3b82f6`); harmless but inconsistent with the single-accent rule the UI plan asserts.
8. **Coverage excludes `electron/main.ts` and `electron/preload.cts`** (documented in `vite.config.ts`), yet main.ts now carries the window lifecycle and quit-flush logic — the least-tested critical path is also the unmeasured one.
9. **`warming.test.ts` still burns ~750 ms per test on real timers** (5.3 s of the 7.3 s wall clock) and its `flush(n)` magic numbers still track the current await depth; the round-1 note stands.
10. **Bench defects not touched**: `bench-scan.cjs` still labels an in-process warm run "COLD"; `bench-e2e.mjs` still never wipes its userData directory between runs; the generated album is still ~2.5× the stated size target; no npm scripts or README entries for any bench.
11. **CI still single-OS** with no `concurrency` group or `timeout-minutes`; the darwin branches in `main.ts`/`menu.ts` remain exercised by nothing.
12. ~~**`release/` still holds 1.4.3 installers** while `package.json` says 1.4.4~~ — **overtaken**: the 1.4.4 installer, blockmap and `latest.yml` were built and shipped at 04:02 on 2026-12-25. Not an issue.

## Coverage picture (measured, 59% overall lines)

Zero coverage: `src/App.tsx` (238 lines — the composition root), `src/hooks/useViewerTransform.ts` (152 — the largest hook), `Toolbar.tsx`, `TagFilter.tsx`, `SlideshowConfig.tsx`, `Modal.tsx`, `HelpDialog.tsx`, `main.tsx`, `ErrorBoundary.tsx`, `usePersistedState.ts`, `usePreviewWarmer.ts`, `electron/menu.ts`.
Well covered: `protocols.ts` 100%, `scan.ts` 100%, `Sidebar.tsx` 100%, `scheduler.ts` 96%, `metadata-cache.ts` 95%, `thumbnail-cache.ts` 98%, all `src/utils/*` ≥ 89%.
The distribution is the story: the pure logic and the protocol layer are tested to the hilt; the composition root, the transform hook, and every dialog component are not. Framing per the working agent: the real gap is `App.tsx` and `useViewerTransform.ts`; `main.tsx` and `ErrorBoundary.tsx` on the zero list are noise and need no tests.

## Priorities for the next round

1. **File watching** with a debounced `fs.watch` emitting `directory:changed` — the single largest behavioral gap left.
2. **Tests for `App.tsx` and `useViewerTransform.ts`** — the two zero-coverage cores; keyboard map, modal guard, drop handling, title sync, and zoom/pan/wheel are all untested today.
3. **Warming throughput**: batch scheduler submissions, memoise existence checks per session, give prefetch its own tier or flag.
4. **Cache hygiene**: normalise keys for Windows; enforce caps during the session; bound thumbnail cleanup concurrency; add thumbnail in-flight dedup.
5. **Shell surface**: Edit menu, navigation guard, unhandled-rejection and crash handling, `setAppUserModelId`.
6. **Error fidelity**: discriminated `directory:load` result; shape-validated `_tags.json`; refresh `resolution`/`mimeType`/`isAnimated` in the metadata phase.
7. **Product surface in value order**: EXIF/orientation and correct cache encoding, rotation, filename search, file operations, updater.
8. **Remaining papercuts**: touch pan, measured fit-height, banner overlap, thumbnail clipping, toolbar contrast. (Slideshow-behind-modals and the Space-at-end flash are by design — see Dispositions.)
9. **Test hygiene**: fake timers in `warming.test.ts`; refresh the focus-trap focusable list; cover the original-display preload branch; fix the mtime-0 URL edge.
10. **CI and benches**: concurrency group and timeout; consider a mac runner for the darwin branches; npm scripts and README entries for benches; correct the cold/warm labels and dataset weight.