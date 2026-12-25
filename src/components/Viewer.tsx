import type { FitMode, ImageItem, SlideshowTransition as SlideshowTransitionType, TagIndex } from '../types'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import { useState, useEffect, useMemo, useRef } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  FilterX,
  FolderOpen,
  Grid2x2,
  ImageOff,
  Info,
  Loader2,
  Maximize,
  Minus,
  Plus,
} from 'lucide-react'
import { formatFileSize, formatResolution, formatDate } from '../utils/format'
import { getRenderedImageSize } from '../utils/zoom'
import { getDisplayUrl, isPreviewToOriginalUpgrade } from '../utils/display'
import { getTagEntry } from '../utils/tags'
import ExifPanel, { type ExifData } from './ExifPanel'
import SlideshowTransition from './SlideshowTransition'

interface ViewerProps {
  selectedImage: ImageItem | null
  fitMode: FitMode
  customZoomPercent: number
  isPictureMode: boolean
  picturePan: { x: number; y: number }
  naturalImageSize: { width: number; height: number }
  isImageLoading: boolean
  imageLoadError: boolean
  isSlideshowPlaying: boolean
  slideshowTransition: SlideshowTransitionType
  slideshowTransitionMs: number
  navigationDirection: 1 | -1
  onDoubleClick: (event?: ReactMouseEvent<HTMLDivElement>) => void
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void
  onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => void
  onImageLoad: (event: React.SyntheticEvent<HTMLImageElement>) => void
  onImageError: () => void
  viewerStageRef: React.RefObject<HTMLDivElement>
  viewerImageRef: React.RefObject<HTMLImageElement>
  tagIndex?: TagIndex | null
  // Why nothing is selected: the copy must not tell the user to open a
  // folder when a folder IS open but the tag filters exclude everything.
  emptyState?: 'no-folder' | 'folder-empty' | 'filtered-empty' | 'loading'
  onClearFilters?: () => void
  onBrowseFolder?: () => void
  onOpenPicture?: () => void
  onNavigatePrev?: () => void
  onNavigateNext?: () => void
  canNavigatePrev?: boolean
  canNavigateNext?: boolean
  onZoomIn?: () => void
  onZoomOut?: () => void
  onFitScreen?: () => void
  onActualSize?: () => void
  onTagClick?: (tag: string) => void
  selectedTags?: Set<string>
  positionText?: string
  isExifOpen?: boolean
  onToggleExif?: () => void
  exifData?: ExifData | null
  isExifLoading?: boolean
  recentFolders?: string[]
  onOpenRecentFolder?: (dir: string) => void
  onStageContextMenu?: (event: ReactMouseEvent<HTMLDivElement>) => void
  onStartFileDrag?: (filePath: string) => void
}

function getFolderName(dirPath: string): string {
  const trimmed = dirPath.replace(/[\\/]+$/, '')
  if (!trimmed) return dirPath
  const normalized = trimmed.replace(/\\/g, '/')
  const lastSlash = normalized.lastIndexOf('/')
  return lastSlash >= 0 ? normalized.slice(lastSlash + 1) : normalized
}

function getViewerClassName(fitMode: FitMode) {
  switch (fitMode) {
    case 'actual':
      return 'viewer-image viewer-image-actual'
    case 'fit-width':
      return 'viewer-image viewer-image-fit-width'
    case 'fit-height':
      return 'viewer-image viewer-image-fit-height'
    case 'custom':
      return 'viewer-image viewer-image-custom'
    default:
      return 'viewer-image viewer-image-fit-screen'
  }
}

// Phase A streams images with placeholder v=0&sz=0 before Phase B metadata
// arrives with the real mtime/size. Keep the existing pbprev: URL when only
// those placeholders hydrate so Chromium does not re-fetch/re-decode the exact
// same preview. Genuine modifications (where neither v nor sz is 0) still swap.
function isSamePreviewMetadataHydration(currentUrl: string, nextUrl: string): boolean {
  if (!currentUrl.startsWith('pbprev:') || !nextUrl.startsWith('pbprev:')) {
    return false
  }
  try {
    const current = new URL(currentUrl)
    const next = new URL(nextUrl)
    const currentPath = current.searchParams.get('path')
    if (!currentPath || currentPath !== next.searchParams.get('path')) {
      return false
    }
    return current.searchParams.get('v') === '0' && current.searchParams.get('sz') === '0'
  } catch {
    return false
  }
}

export default function Viewer({
  selectedImage,
  fitMode,
  customZoomPercent,
  isPictureMode,
  picturePan,
  naturalImageSize,
  isImageLoading,
  imageLoadError,
  isSlideshowPlaying,
  slideshowTransition,
  slideshowTransitionMs,
  navigationDirection,
  onDoubleClick,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onImageLoad,
  onImageError,
  viewerStageRef,
  viewerImageRef,
  tagIndex,
  emptyState = 'no-folder',
  onClearFilters,
  onBrowseFolder,
  onOpenPicture,
  onNavigatePrev,
  onNavigateNext,
  canNavigatePrev,
  canNavigateNext,
  onZoomIn,
  onZoomOut,
  onFitScreen,
  onActualSize,
  onTagClick,
  selectedTags,
  positionText,
  isExifOpen,
  onToggleExif,
  exifData,
  isExifLoading,
  recentFolders,
  onOpenRecentFolder,
  onStageContextMenu,
  onStartFileDrag,
}: ViewerProps) {
  // Track the stage size via ResizeObserver so render-time style computation
  // never has to read layout off a DOM ref mid-render.
  const [stageSize, setStageSize] = useState<{ width: number; height: number } | undefined>(undefined)
  const [showCheckerboard, setShowCheckerboard] = useState(false)

  // The display URL is the fast disk-cached preview whenever it carries enough
  // pixels for the current fit mode; the full original only when zooming or
  // format requires it. Decode cost scales with pixels — this choice is what
  // makes next-photo navigation cheap.
  const displayUrl = useMemo(
    () => (selectedImage ? getDisplayUrl(selectedImage, fitMode, customZoomPercent, stageSize) : ''),
    [selectedImage, fitMode, customZoomPercent, stageSize],
  )

  // Hot-swap: when the display URL upgrades preview→original for the same
  // image (zooming into detail), keep the preview on screen while the
  // original preloads — a direct src swap blanks the img element for the
  // entire stream+decode of a file 10x larger. Anything else (navigation,
  // zooming back out) swaps immediately; previews make that cheap.
  const [renderedUrl, setRenderedUrl] = useState(displayUrl)
  const hydratedFromRef = useRef<{ renderedUrl: string; hydratedDisplayUrl: string } | null>(null)
  useEffect(() => {
    if (displayUrl === renderedUrl) {
      return
    }
    if (isSamePreviewMetadataHydration(renderedUrl, displayUrl)) {
      const prevHydration = hydratedFromRef.current
      if (
        prevHydration === null ||
        prevHydration.renderedUrl !== renderedUrl ||
        prevHydration.hydratedDisplayUrl === displayUrl
      ) {
        hydratedFromRef.current = { renderedUrl, hydratedDisplayUrl: displayUrl }
        return
      }
      // A subsequent file modification after initial Phase A→B hydration
      // must swap to the newer preview URL rather than staying pinned on v=0.
      hydratedFromRef.current = null
      setRenderedUrl(displayUrl)
      return
    }
    if (!isPreviewToOriginalUpgrade(renderedUrl, displayUrl)) {
      hydratedFromRef.current = null
      setRenderedUrl(displayUrl)
      return
    }
    let cancelled = false
    const target = displayUrl
    const preloader = new Image()
    // Swapping even on error surfaces the broken-image state rather than
    // soft-locking the viewer on a stale preview.
    preloader.onload = preloader.onerror = () => {
      if (!cancelled) {
        hydratedFromRef.current = null
        setRenderedUrl(target)
      }
    }
    preloader.src = target
    return () => {
      cancelled = true
      preloader.onload = preloader.onerror = null
      preloader.src = ''
    }
  }, [displayUrl, renderedUrl])

  // The parent resets naturalImageSize to {0,0} while the next image loads, so
  // keep the last NON-ZERO size in state to size skeleton placeholders and
  // transition images cleanly without reading refs during render.
  const [lastNaturalSize, setLastNaturalSize] = useState(naturalImageSize)
  useEffect(() => {
    if (naturalImageSize.width > 0 && naturalImageSize.height > 0) {
      setLastNaturalSize((prev) =>
        prev.width === naturalImageSize.width && prev.height === naturalImageSize.height
          ? prev
          : naturalImageSize,
      )
    }
  }, [naturalImageSize])

  const effectiveNaturalSize =
    naturalImageSize.width > 0 && naturalImageSize.height > 0
      ? naturalImageSize
      : lastNaturalSize

  const hasSelectedImage = selectedImage !== null
  useEffect(() => {
    const stage = viewerStageRef.current
    if (!stage) return
    const update = () => {
      const { clientWidth, clientHeight } = stage
      // A zero-size stage means "not laid out" — leave undefined so
      // getRenderedImageSize falls back to the window dimensions.
      setStageSize(clientWidth > 0 && clientHeight > 0 ? { width: clientWidth, height: clientHeight } : undefined)
    }
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(stage)
    return () => observer.disconnect()
  }, [viewerStageRef, hasSelectedImage])

  const viewerClassName = `${getViewerClassName(fitMode)}${isPictureMode ? ' viewer-image-picture-mode' : ''}${showCheckerboard ? ' viewer-image-checkerboard' : ''}`
  const viewerStageClassName = `viewer-stage viewer-stage-${fitMode}${isPictureMode ? ' viewer-stage-picture-mode' : ''}`
  const viewerCanvasClassName = `viewer-canvas viewer-canvas-${fitMode}${isPictureMode ? ' viewer-canvas-picture-mode' : ''}`
  const viewerImageStyle = useMemo(() => {
    const customPixelWidth = naturalImageSize.width > 0 ? `${Math.round((naturalImageSize.width * customZoomPercent) / 100)}px` : `${customZoomPercent}%`
    return fitMode === 'custom'
      ? { width: customPixelWidth, height: 'auto', maxWidth: 'none', maxHeight: 'none' }
      : undefined
  }, [fitMode, customZoomPercent, naturalImageSize])
  const pictureModeImageStyle = useMemo(() => {
    if (!isPictureMode) {
      return viewerImageStyle
    }

    const rendered = getRenderedImageSize(naturalImageSize, fitMode, customZoomPercent)

    if (rendered.width <= 0 || rendered.height <= 0) {
      return { transform: `translate(${picturePan.x}px, ${picturePan.y}px)` }
    }

    return {
      width: `${Math.round(rendered.width)}px`,
      height: `${Math.round(rendered.height)}px`,
      maxWidth: 'none',
      maxHeight: 'none',
      transform: `translate(${picturePan.x}px, ${picturePan.y}px)`,
    }
  }, [isPictureMode, viewerImageStyle, naturalImageSize, fitMode, customZoomPercent, picturePan])

  const skeletonSize = useMemo(
    () => (isImageLoading ? getRenderedImageSize(effectiveNaturalSize, fitMode, customZoomPercent, stageSize) : null),
    [isImageLoading, effectiveNaturalSize, fitMode, customZoomPercent, stageSize],
  )

  const selectedImageTags = useMemo(() => {
    if (!tagIndex || !selectedImage) {
      return []
    }
    return getTagEntry(tagIndex.images, selectedImage.name)?.tags ?? []
  }, [tagIndex, selectedImage])

  const zoomLabel = useMemo(() => {
    if (fitMode === 'custom') {
      return `${customZoomPercent}%`
    }
    if (fitMode === 'actual') {
      return '100%'
    }
    if (naturalImageSize.width > 0) {
      const rendered = getRenderedImageSize(naturalImageSize, fitMode, customZoomPercent, stageSize)
      if (rendered.width > 0) {
        return `${Math.round((rendered.width / naturalImageSize.width) * 100)}%`
      }
    }
    if (fitMode === 'fit-width') {
      return 'Width'
    }
    if (fitMode === 'fit-height') {
      return 'Height'
    }
    return 'Fit'
  }, [fitMode, customZoomPercent, naturalImageSize, stageSize])

  const handleZoomReadoutClick = () => {
    if (fitMode === 'actual' || fitMode === 'custom') {
      if (onFitScreen) {
        onFitScreen()
      } else {
        onDoubleClick()
      }
    } else if (onActualSize) {
      onActualSize()
    } else {
      onDoubleClick()
    }
  }

  if (!selectedImage) {
    const showOpenActions = Boolean(onBrowseFolder || onOpenPicture)
    return (
      <div
        className="empty-state"
        onDragOver={(event) => {
          event.preventDefault()
          event.dataTransfer.dropEffect = 'copy'
        }}
        role="main"
        aria-label="Picture Browser empty state"
      >
        <div className="empty-state-card">
          {emptyState === 'filtered-empty' ? (
            <>
              <div className="empty-state-icon" aria-hidden="true">
                <FilterX size={28} strokeWidth={1.6} />
              </div>
              <h1>No matching images</h1>
              <p>No images in this folder match the active tag filters.</p>
              {onClearFilters ? (
                <div className="empty-state-actions">
                  <button type="button" className="empty-state-action" onClick={onClearFilters}>
                    Clear tag filters
                  </button>
                </div>
              ) : null}
            </>
          ) : emptyState === 'loading' ? (
            <>
              <div className="empty-state-icon empty-state-icon-spin" aria-hidden="true">
                <Loader2 size={28} strokeWidth={1.6} />
              </div>
              <h1>Picture Browser</h1>
              <p>Loading folder…</p>
            </>
          ) : emptyState === 'folder-empty' ? (
            <>
              <div className="empty-state-icon" aria-hidden="true">
                <ImageOff size={28} strokeWidth={1.6} />
              </div>
              <h1>Picture Browser</h1>
              <p>No supported images found in this folder.</p>
              {showOpenActions ? (
                <div className="empty-state-actions">
                  {onBrowseFolder ? (
                    <button type="button" className="empty-state-action" onClick={onBrowseFolder}>
                      Open Folder
                    </button>
                  ) : null}
                  {onOpenPicture ? (
                    <button type="button" className="empty-state-action empty-state-action-secondary" onClick={onOpenPicture}>
                      Open Image
                    </button>
                  ) : null}
                </div>
              ) : null}
              <p className="empty-state-hint">Open a different folder or drop one here</p>
            </>
          ) : (
            <>
              <div className="empty-state-icon" aria-hidden="true">
                <FolderOpen size={28} strokeWidth={1.6} />
              </div>
              <h1>Picture Browser</h1>
              <p>Open a local folder or network share to browse images.</p>
              <p>Use Left and Right arrow keys to move between pictures.</p>
              {showOpenActions ? (
                <div className="empty-state-actions">
                  {onBrowseFolder ? (
                    <button type="button" className="empty-state-action" onClick={onBrowseFolder}>
                      Open Folder
                    </button>
                  ) : null}
                  {onOpenPicture ? (
                    <button type="button" className="empty-state-action empty-state-action-secondary" onClick={onOpenPicture}>
                      Open Image
                    </button>
                  ) : null}
                </div>
              ) : null}
              {recentFolders && recentFolders.length > 0 && onOpenRecentFolder ? (
                <div className="empty-recent-section">
                  <h2 className="empty-recent-title">Recent Folders</h2>
                  <div className="empty-recent-list">
                    {recentFolders.slice(0, 5).map((dir) => (
                      <button
                        key={dir}
                        type="button"
                        className="recent-folder-item"
                        onClick={() => onOpenRecentFolder(dir)}
                        title={dir}
                      >
                        <span className="recent-folder-name">{getFolderName(dir)}</span>
                        <span className="recent-folder-path">{dir}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              <p className="empty-state-hint">Or drag and drop a folder here</p>
            </>
          )}
        </div>
      </div>
    )
  }

  // renderedUrl initializes empty: useState captures it on the very first
  // mount, when nothing is selected yet. Fall back to the live displayUrl so
  // the img never commits an empty src; the hot-swap hold still wins whenever
  // renderedUrl is real.
  const stableUrl = isSamePreviewMetadataHydration(renderedUrl, displayUrl)
    ? renderedUrl
    : (renderedUrl || displayUrl)
  const useSlideshowTransition = isSlideshowPlaying && slideshowTransition !== 'none'

  return (
    <>
      <div
        ref={viewerStageRef}
        className={viewerStageClassName}
        onDoubleClick={onDoubleClick}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onContextMenu={onStageContextMenu}
        role="region"
        aria-label="Image viewer"
        aria-live="polite"
      >
        <div className={viewerCanvasClassName}>
          {useSlideshowTransition ? (
            <SlideshowTransition
              displayUrl={isSamePreviewMetadataHydration(renderedUrl, displayUrl) ? renderedUrl : displayUrl}
              alt={selectedImage.name}
              fitMode={fitMode}
              customZoomPercent={customZoomPercent}
              isPictureMode={isPictureMode}
              picturePan={picturePan}
              naturalImageSize={naturalImageSize}
              lastKnownNaturalSize={effectiveNaturalSize}
              stageSize={stageSize}
              slideshowTransition={slideshowTransition}
              slideshowTransitionMs={slideshowTransitionMs}
              navigationDirection={navigationDirection}
              imageLoadError={imageLoadError}
              viewerClassName={viewerClassName}
              showCheckerboard={showCheckerboard}
              pictureModeImageStyle={pictureModeImageStyle}
              viewerImageRef={viewerImageRef}
              onImageLoad={onImageLoad}
              onImageError={onImageError}
            />
          ) : imageLoadError ? (
            <div className="viewer-error" role="alert">
              <p>Unable to display this image.</p>
              <p className="viewer-error-detail">The file may be corrupted or in an unsupported format.</p>
            </div>
          ) : (
            <img
              ref={viewerImageRef}
              className={viewerClassName}
              style={pictureModeImageStyle}
              src={stableUrl}
              alt={selectedImage.name}
              draggable={Boolean(onStartFileDrag)}
              decoding="async"
              onLoad={onImageLoad}
              onError={onImageError}
              onDragStart={(event) => {
                event.preventDefault()
                if (onStartFileDrag) {
                  onStartFileDrag(selectedImage.path)
                }
              }}
            />
          )}
          {isImageLoading ? (
            <>
              {skeletonSize && skeletonSize.width > 0 && skeletonSize.height > 0 ? (
                <div
                  className="skeleton-placeholder"
                  style={{
                    width: `${Math.round(skeletonSize.width)}px`,
                    height: `${Math.round(skeletonSize.height)}px`,
                  }}
                  aria-hidden="true"
                />
              ) : null}
              <div className="viewer-loading">
                <div className="viewer-loading-spinner" />
              </div>
            </>
          ) : null}
        </div>
        {!isSlideshowPlaying && onNavigatePrev ? (
          <button
            type="button"
            className="viewer-nav-chevron viewer-nav-prev"
            aria-label="Previous image"
            title="Previous image"
            disabled={!canNavigatePrev}
            onClick={onNavigatePrev}
            onPointerDown={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            <ChevronLeft size={22} strokeWidth={1.75} />
          </button>
        ) : null}
        {!isSlideshowPlaying && onNavigateNext ? (
          <button
            type="button"
            className="viewer-nav-chevron viewer-nav-next"
            aria-label="Next image"
            title="Next image"
            disabled={!canNavigateNext}
            onClick={onNavigateNext}
            onPointerDown={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            <ChevronRight size={22} strokeWidth={1.75} />
          </button>
        ) : null}
        <div
          className={`viewer-zoom-hud${isSlideshowPlaying ? ' viewer-zoom-hud-quiet' : ''}`}
          role="toolbar"
          aria-label="Viewer zoom controls"
          onPointerDown={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            className="viewer-zoom-btn"
            aria-label="Zoom out"
            title="Zoom out"
            disabled={!onZoomOut}
            onClick={onZoomOut}
          >
            <Minus size={14} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            className="viewer-zoom-readout-btn"
            aria-label={`Zoom ${zoomLabel}, toggle fit or actual size`}
            title="Toggle fit / actual size"
            onClick={handleZoomReadoutClick}
          >
            <span className={`viewer-zoom-readout${fitMode === 'custom' ? ' zoom-readout' : ''}`}>
              {zoomLabel}
            </span>
          </button>
          <button
            type="button"
            className="viewer-zoom-btn"
            aria-label="Zoom in"
            title="Zoom in"
            disabled={!onZoomIn}
            onClick={onZoomIn}
          >
            <Plus size={14} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            className={`viewer-zoom-btn${fitMode === 'fit-screen' ? ' viewer-zoom-btn-active' : ''}`}
            aria-label="Fit to screen"
            aria-pressed={fitMode === 'fit-screen'}
            title="Fit to screen"
            disabled={!onFitScreen}
            onClick={onFitScreen}
          >
            <Maximize size={13} strokeWidth={1.75} />
          </button>
          <span className="viewer-zoom-divider" aria-hidden="true" />
          <button
            type="button"
            className={`viewer-zoom-btn${showCheckerboard ? ' viewer-zoom-btn-active' : ''}`}
            aria-label="Toggle transparency grid"
            aria-pressed={showCheckerboard}
            title="Toggle transparency grid"
            onClick={() => setShowCheckerboard((prev) => !prev)}
          >
            <Grid2x2 size={14} strokeWidth={1.75} />
          </button>
        </div>
        <ExifPanel
          image={selectedImage}
          exif={exifData ?? null}
          isLoading={isExifLoading}
          isOpen={!!isExifOpen && !isPictureMode}
          onClose={onToggleExif ?? (() => {})}
        />
      </div>
      <div className={`viewer-info-bar${isPictureMode ? ' viewer-info-bar-hidden' : ''}`}>
        {positionText ? (
          <span className="viewer-info-pos" aria-label="Image position">{positionText}</span>
        ) : null}
        <div className="viewer-info-name" title={selectedImage.name}>
          <strong>{selectedImage.name}</strong>
        </div>
        <div className="viewer-info-meta">
          <span>{formatResolution(selectedImage)}</span>
          <span className="viewer-info-sep" aria-hidden="true">·</span>
          <span>{formatFileSize(selectedImage.size)}</span>
          <span className="viewer-info-sep" aria-hidden="true">·</span>
          <span>{formatDate(selectedImage.modifiedTime)}</span>
          <span className="viewer-info-sep" aria-hidden="true">·</span>
          <span>{selectedImage.isAnimated ? 'Animated' : 'Static'}</span>
        </div>
        {selectedImageTags.length > 0 ? (
          <div className="viewer-tags">
            {selectedImageTags.map((tag) => (
              onTagClick ? (
                <button
                  key={tag}
                  type="button"
                  className={`viewer-tag viewer-tag-button${selectedTags?.has(tag) ? ' viewer-tag-active' : ''}`}
                  aria-pressed={Boolean(selectedTags?.has(tag))}
                  onClick={() => onTagClick(tag)}
                >
                  {tag}
                </button>
              ) : (
                <span key={tag} className="viewer-tag">
                  {tag}
                </span>
              )
            ))}
          </div>
        ) : null}
        {onToggleExif ? (
          <button
            type="button"
            className={`viewer-info-btn${isExifOpen ? ' viewer-info-btn-active' : ''}`}
            aria-label="Toggle photo info"
            aria-pressed={!!isExifOpen}
            title="Photo info (I)"
            onClick={onToggleExif}
          >
            <Info size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </>
  )
}
