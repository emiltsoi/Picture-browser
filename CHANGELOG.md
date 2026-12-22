# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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