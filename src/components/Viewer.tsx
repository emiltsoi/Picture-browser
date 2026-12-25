import type { FitMode, ImageItem, SlideshowTransition as SlideshowTransitionType, TagIndex } from '../types'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useState, useEffect, useMemo, useRef } from 'react'
import { formatFileSize, formatResolution, formatDate } from '../utils/format'
import { getRenderedImageSize } from '../utils/zoom'
import { getDisplayUrl, isPreviewToOriginalUpgrade } from '../utils/display'
import { getTagEntry } from '../utils/tags'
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
  onDoubleClick: () => void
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
}: ViewerProps) {
  // Track the stage size via ResizeObserver so render-time style computation
  // never has to read layout off a DOM ref mid-render.
  const [stageSize, setStageSize] = useState<{ width: number; height: number } | undefined>(undefined)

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

  const viewerClassName = `${getViewerClassName(fitMode)}${isPictureMode ? ' viewer-image-picture-mode' : ''}`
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

  if (!selectedImage) {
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
        {emptyState === 'filtered-empty' ? (
          <>
            <h1>No matching images</h1>
            <p>No images in this folder match the active tag filters.</p>
            {onClearFilters ? (
              <button type="button" className="empty-state-action" onClick={onClearFilters}>
                Clear tag filters
              </button>
            ) : null}
          </>
        ) : emptyState === 'loading' ? (
          <>
            <h1>Picture Browser</h1>
            <p>Loading folder…</p>
          </>
        ) : emptyState === 'folder-empty' ? (
          <>
            <h1>Picture Browser</h1>
            <p>No supported images found in this folder.</p>
            <p className="empty-state-hint">Open a different folder or drop one here</p>
          </>
        ) : (
          <>
            <h1>Picture Browser</h1>
            <p>Open a local folder or network share to browse images.</p>
            <p>Use Left and Right arrow keys to move between pictures.</p>
            <p className="empty-state-hint">Or drag and drop a folder here</p>
          </>
        )}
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
              draggable={false}
              decoding="async"
              onLoad={onImageLoad}
              onError={onImageError}
              onDragStart={(event) => event.preventDefault()}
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
        {fitMode === 'custom' ? (
          <div className="zoom-readout" aria-hidden="true">
            {customZoomPercent}%
          </div>
        ) : null}
      </div>
      <div className={`viewer-info-bar${isPictureMode ? ' viewer-info-bar-hidden' : ''}`}>
        <div>
          <strong>{selectedImage.name}</strong>
        </div>
        <div>{formatResolution(selectedImage)}</div>
        <div>{formatFileSize(selectedImage.size)}</div>
        <div>{formatDate(selectedImage.modifiedTime)}</div>
        <div>{selectedImage.isAnimated ? 'Animated' : 'Static'}</div>
        {selectedImageTags.length > 0 ? (
          <div className="viewer-tags">
            {selectedImageTags.map((tag) => (
              <span key={tag} className="viewer-tag">
                {tag}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </>
  )
}
