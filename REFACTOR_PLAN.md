# Refactor & Optimization Plan

This plan is based on the comprehensive code review of the Picture Browser repository.

---

## Phase 1 — Fix High-Priority Bugs (Do First)

### 1. Keyboard Stale Closure Bug
- **File:** `src/App.tsx`
- **Problem:** The `keydown` listener effect depends only on `[images.length, isHelpOpen, isPictureMode]`. `goToPreviousImage`/`goToNextImage` close over `displayImages`, which can be stale after tag filtering without `images.length` changing.
- **Fix:** Add `displayImages` to the effect dependency array, or use a ref to hold the latest `displayImages`.

### 2. Preload CJS API Mismatch
- **File:** `electron/preload.cjs`
- **Problem:** `loadDimensions` is exposed in `preload.ts` but missing from `preload.cjs`. The renderer calling it in production will throw.
- **Fix:** Add `loadDimensions: (filePaths) => ipcRenderer.invoke('directory:load-dimensions', filePaths)` to `preload.cjs`.

### 3. Slideshow Timer Never Stops at End
- **File:** `src/hooks/useSlideshow.ts`
- **Problem:** When `config.stopAtEnd` is true, the branch is a no-op but the `setInterval` timer keeps firing indefinitely. Also, the `loop` and non-`loop` branches are identical.
- **Fix:** When `stopAtEnd` is reached, clear the interval and signal stop. Simplify the `loop`/non-`loop` branches.

---

## Phase 2 — Deduplicate and Centralize

### 4. Extract Shared Utilities
Create shared utility modules:
- `src/utils/format.ts`: `formatFileSize`, `formatResolution`
- `src/utils/zoom.ts`: `clampZoomPercent`, `getRenderedImageSize`, `getClampedPicturePan`
- `src/utils/sort.ts` / `electron/utils.ts`: `compareValues`, `sortImages`
- `src/utils/mime.ts`: `getMimeType`
- `src/utils/image.ts`: `getSelectedImageIndex`

Use them across `App.tsx`, `Toolbar.tsx`, `Viewer.tsx`, `Sidebar.tsx`, `useViewerTransform.ts`, and `electron/main.ts`.

### 5. Single Source of Truth for Types
- Move all shared types into `src/types.ts` and `electron/types.ts`.
- Import types in `src/vite-env.d.ts` instead of re-declaring inline.

### 6. Extract `useFocusTrap`
- Move duplicated focus-trap logic from `HelpDialog.tsx` and `SlideshowConfig.tsx` into `src/hooks/useFocusTrap.ts`.

---

## Phase 3 — Simplify Architecture

### 7. Decide Fate of Dead Code Files
- `electron/utils.ts`: Use it in `electron/main.ts` and remove inline duplicates, or delete it.
- `src/hooks/useImageLibrary.ts`: Wire into `App.tsx` or delete.
- `src/hooks/useViewerTransform.ts`: Wire into `App.tsx` or delete.

### 8. Simplify Dual-Index Navigation
- **File:** `src/App.tsx`
- **Problem:** `selectedIndex` indexes `images`, while `displaySelectedIndex` indexes `filteredImages`. Every navigation does multiple O(n) `findIndex` calls.
- **Fix:** Store `selectedPath` as state, and derive indexes via memoized lookups or a `Map<path, index>`.

---

## Phase 4 — Polish and Cleanup

### 9. Remove Unused IPC APIs
- `toDataUrl` is exposed but never called from renderer.
- Decide if `loadDimensions` is needed; if not, remove from both preloads and `main.ts`.

### 10. Sort Effect Dependencies
- **File:** `src/App.tsx` sort-change effect
- **Problem:** Effect calls `loadDirectory` but omits it and related state from dependencies.
- **Fix:** Add correct dependencies or refactor into a dedicated effect inside `loadDirectory`.

### 11. Thumbnail Cache Eviction
- **File:** `electron/main.ts`
- **Problem:** Cache key includes width/height; changing thumbnail size creates orphaned files.
- **Fix:** On app startup, scan `userData/thumbs/` and remove entries older than 30 days.

---

## Phase 5 — Verification

### 12. Build and Test
- [ ] `npm run build`
- [ ] `npm run test:run`
- [ ] `npm run dev` smoke tests:
  - [ ] Keyboard navigation
  - [ ] Tag filtering + keyboard nav
  - [ ] Slideshow with `stopAtEnd`
  - [ ] Thumbnail size changes
  - [ ] Fullscreen / picture mode
  - [ ] Drag pan and pinch zoom
- [ ] `npm run dist:win` succeeds
