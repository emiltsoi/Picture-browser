import type { FitMode, ImageItem, SlideshowTransition, TagIndex } from '../types'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import { useState, useEffect, useRef, useMemo } from 'react'
import { formatFileSize, formatResolution, formatDate } from '../utils/format'
import { getRenderedImageSize } from '../utils/zoom'
import { getDisplayUrl, isPreviewToOriginalUpgrade } from '../utils/display'
import { getSlideTransform } from '../utils/slideshow'
import { getTagEntry } from '../utils/tags'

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
  slideshowTransition: SlideshowTransition
  slideshowTransitionMs: number
  navigationDirection: 1 | -1
  onMouseDown: (event: ReactMouseEvent<HTMLDivElement>) => void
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
  onMouseDown,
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
  useEffect(() => {
    if (displayUrl === renderedUrl) {
      return
    }
    if (!isPreviewToOriginalUpgrade(renderedUrl, displayUrl)) {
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
        setRenderedUrl(target)
      }
    }
    preloader.src = target
    return () => {
      cancelled = true
    }
  }, [displayUrl, renderedUrl])

  // `animating` is false on the first frame of a transition (images mount in
  // their START state) then flipped to true on the next frame so CSS animates
  // to the END state.
  const [animating, setAnimating] = useState(false)
  // Natural size of the outgoing image, captured when a transition begins so
  // the outgoing image keeps its own aspect ratio instead of the incoming one.
  const [prevNaturalSize, setPrevNaturalSize] = useState(naturalImageSize)
  const prevImageUrlRef = useRef(displayUrl)
  // The parent resets naturalImageSize to {0,0} while the next image loads, so
  // keep the last NON-ZERO size to size transition images correctly.
  const lastNaturalSizeRef = useRef(naturalImageSize)

  useEffect(() => {
    if (naturalImageSize.width > 0 && naturalImageSize.height > 0) {
      lastNaturalSizeRef.current = naturalImageSize
    }
  }, [naturalImageSize])

  // Update ref when URL changes outside of slideshow
  useEffect(() => {
    if (!isSlideshowPlaying || slideshowTransition === 'none') {
      prevImageUrlRef.current = displayUrl
      setPrevNaturalSize(lastNaturalSizeRef.current)
    }
  }, [displayUrl, isSlideshowPlaying, slideshowTransition, naturalImageSize])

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
  }, [viewerStageRef, selectedImage])

  useEffect(() => {
    if (isSlideshowPlaying && slideshowTransition !== 'none' && displayUrl !== prevImageUrlRef.current) {
      // Start transition. naturalImageSize has just been reset to {0,0} for the
      // incoming image, so use the last non-zero size (the OLD image) for the
      // outgoing image. Mount in the START state, then flip to END next frame.
      setPrevNaturalSize(lastNaturalSizeRef.current)
      setAnimating(false)
      const raf = requestAnimationFrame(() => {
        requestAnimationFrame(() => setAnimating(true))
      })
      const timer = setTimeout(() => {
        prevImageUrlRef.current = displayUrl
        setAnimating(false)
      }, slideshowTransitionMs)
      return () => {
        cancelAnimationFrame(raf)
        clearTimeout(timer)
      }
    }
  }, [displayUrl, isSlideshowPlaying, slideshowTransition, slideshowTransitionMs])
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

  const transitionStyle = isSlideshowPlaying && slideshowTransition !== 'none'
    ? {
        transition: `opacity ${slideshowTransitionMs}ms ease-in-out, transform ${slideshowTransitionMs}ms ease-in-out`,
        willChange: 'opacity, transform' as const,
      }
    : {}

  // Outgoing image opacity for crossfade: starts at 1, animates to 0.
  const crossfadeStyle = slideshowTransition === 'crossfade'
    ? { opacity: animating ? 0 : 1 }
    : { opacity: 1 }

  // Center absolute positioned images during transitions
  const absoluteCenterStyle = {
    position: 'absolute' as const,
    top: '50%',
    left: '50%',
  }

  // Combine centering with slide transition.
  // Incoming (isEntering): starts off-screen right, ends centered.
  // Outgoing: starts centered, ends off-screen left.
  const slideTransformFor = (isEntering: boolean) =>
    slideshowTransition === 'slide'
      ? getSlideTransform(navigationDirection, isEntering, animating)
      : 'translate(-50%, -50%)'

  // For transitions, size each image from its OWN natural size so outgoing and
  // incoming images (which may have different aspect ratios) are not distorted.
  const getTransitionImageStyle = (isEntering: boolean) => {
    // Incoming uses the live size once loaded; until then fall back to the last
    // known size so it never balloons to the natural/full size.
    const incomingSize = naturalImageSize.width > 0 ? naturalImageSize : lastNaturalSizeRef.current
    const sizeToUse = isEntering ? incomingSize : prevNaturalSize
    // Size from the measured stage so the transition image matches the size the
    // image is displayed at (respecting current zoom/fit), not the window.
    const rendered = getRenderedImageSize(sizeToUse, fitMode, customZoomPercent, stageSize)
    const slideTransform = slideTransformFor(isEntering)

    const baseStyle: Record<string, string> = { ...absoluteCenterStyle }

    if (rendered.width > 0 && rendered.height > 0) {
      baseStyle.width = `${Math.round(rendered.width)}px`
      baseStyle.height = `${Math.round(rendered.height)}px`
      baseStyle.maxWidth = 'none'
      baseStyle.maxHeight = 'none'
    }

    const panTransform = isPictureMode
      ? `translate(${picturePan.x}px, ${picturePan.y}px)`
      : undefined

    return {
      ...baseStyle,
      transform: panTransform ? `${panTransform} ${slideTransform}` : slideTransform,
    }
  }

  // During transitions, use the base class (no fit-mode sizing) since we set
  // explicit per-image pixel dimensions above.
  const transitionImageClassName = `viewer-image${isPictureMode ? ' viewer-image-picture-mode' : ''}`

  return (
    <>
      <div
        ref={viewerStageRef}
        className={viewerStageClassName}
        onMouseDown={onMouseDown}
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
          {isSlideshowPlaying && slideshowTransition !== 'none' && prevImageUrlRef.current && prevImageUrlRef.current !== displayUrl ? (
            <>
              {/* Incoming image underneath, always fully visible (the destination). */}
              <img
                ref={viewerImageRef}
                className={transitionImageClassName}
                style={{ ...getTransitionImageStyle(true), ...transitionStyle, opacity: 1 }}
                src={displayUrl}
                alt={selectedImage.name}
                draggable={false}
                decoding="async"
                onLoad={onImageLoad}
                onError={onImageError}
                onDragStart={(event) => event.preventDefault()}
              />
              {/* Outgoing image on top: fades out (crossfade) or slides out (slide). */}
              <img
                className={transitionImageClassName}
                style={{ ...getTransitionImageStyle(false), ...transitionStyle, ...crossfadeStyle }}
                src={prevImageUrlRef.current}
                alt={selectedImage.name}
                draggable={false}
                decoding="async"
              />
            </>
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
              // renderedUrl initializes empty: useState captures it on the
              // very first mount, when nothing is selected yet. Rendering
              // that empty string as src makes the img fire a spurious
              // error event — which, since the error now surfaces as viewer
              // state, permanently poisoned the viewer before the correction
              // effect could ever run. Fall back to the live URL; the
              // hot-swap hold still wins whenever renderedUrl is real.
              src={renderedUrl || displayUrl}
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
              {(() => {
                const skeletonSize = getRenderedImageSize(lastNaturalSizeRef.current, fitMode, customZoomPercent, stageSize)
                return skeletonSize.width > 0 && skeletonSize.height > 0 ? (
                  <div
                    className="skeleton-placeholder"
                    style={{
                      width: `${Math.round(skeletonSize.width)}px`,
                      height: `${Math.round(skeletonSize.height)}px`,
                    }}
                    aria-hidden="true"
                  />
                ) : null
              })()}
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
        {tagIndex && (() => {
          const tagEntry = getTagEntry(tagIndex.images, selectedImage.name)
          const tags = tagEntry?.tags ?? []
          if (tags.length === 0) return null
          return (
            <div className="viewer-tags">
              {tags.map((tag) => (
                <span key={tag} className="viewer-tag">
                  {tag}
                </span>
              ))}
            </div>
          )
        })()}
      </div>
    </>
  )
}
