import type { FitMode, ImageItem, SlideshowTransition, TagIndex } from '../types'
import type { MouseEvent as ReactMouseEvent, WheelEvent as ReactWheelEvent, PointerEvent as ReactPointerEvent } from 'react'
import { useState, useEffect } from 'react'

interface ViewerProps {
  selectedImage: ImageItem | null
  selectedImageUrl: string
  fitMode: FitMode
  customZoomPercent: number
  isPictureMode: boolean
  picturePan: { x: number; y: number }
  naturalImageSize: { width: number; height: number }
  isImageLoading: boolean
  isSlideshowPlaying: boolean
  slideshowTransition: SlideshowTransition
  slideshowTransitionMs: number
  onWheel: (event: ReactWheelEvent<HTMLDivElement>) => void
  onMouseDown: (event: ReactMouseEvent<HTMLDivElement>) => void
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void
  onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => void
  onImageLoad: (event: React.SyntheticEvent<HTMLImageElement>) => void
  onImageError: () => void
  viewerStageRef: React.RefObject<HTMLDivElement>
  viewerImageRef: React.RefObject<HTMLImageElement>
  tagIndex?: TagIndex | null
}

const MIN_CUSTOM_ZOOM = 10
const MAX_CUSTOM_ZOOM = 800

function formatFileSize(value: number) {
  if (value < 1024) {
    return `${value} B`
  }

  const units = ['KB', 'MB', 'GB', 'TB']
  let size = value / 1024
  let index = 0

  while (size >= 1024 && index < units.length - 1) {
    size /= 1024
    index += 1
  }

  return `${size.toFixed(size >= 100 ? 0 : 1)} ${units[index]}`
}

function formatDate(value: number) {
  return new Date(value).toLocaleString()
}

function formatResolution(item: ImageItem) {
  if (!item.width || !item.height) {
    return 'Unknown'
  }

  return `${item.width} × ${item.height}`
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

function getRenderedImageSize(naturalImageSize: { width: number; height: number }, fitMode: FitMode, customZoomPercent: number) {
  const natW = naturalImageSize.width
  const natH = naturalImageSize.height

  if (natW <= 0 || natH <= 0) {
    return { width: 0, height: 0 }
  }

  const vpW = window.innerWidth
  const vpH = window.innerHeight

  switch (fitMode) {
    case 'fit-screen': {
      const scale = Math.min(vpW / natW, vpH / natH)
      return { width: natW * scale, height: natH * scale }
    }
    case 'fit-width':
      return { width: vpW, height: natH * (vpW / natW) }
    case 'fit-height':
      return { width: natW * (vpH / natH), height: vpH }
    case 'actual':
      return { width: natW, height: natH }
    case 'custom': {
      const scale = customZoomPercent / 100
      return { width: natW * scale, height: natH * scale }
    }
    default:
      return { width: natW, height: natH }
  }
}

export default function Viewer({
  selectedImage,
  selectedImageUrl,
  fitMode,
  customZoomPercent,
  isPictureMode,
  picturePan,
  naturalImageSize,
  isImageLoading,
  isSlideshowPlaying,
  slideshowTransition,
  slideshowTransitionMs,
  onWheel,
  onMouseDown,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onImageLoad,
  onImageError,
  viewerStageRef,
  viewerImageRef,
  tagIndex,
}: ViewerProps) {
  const [prevImageUrl, setPrevImageUrl] = useState('')
  const [isTransitioning, setIsTransitioning] = useState(false)

  useEffect(() => {
    if (isSlideshowPlaying && slideshowTransition !== 'none' && selectedImageUrl !== prevImageUrl) {
      setIsTransitioning(true)
      const timer = setTimeout(() => {
        setPrevImageUrl(selectedImageUrl)
        setIsTransitioning(false)
      }, slideshowTransitionMs)
      return () => clearTimeout(timer)
    } else {
      setPrevImageUrl(selectedImageUrl)
    }
  }, [selectedImageUrl, isSlideshowPlaying, slideshowTransition, slideshowTransitionMs, prevImageUrl])
  const viewerClassName = `${getViewerClassName(fitMode)}${isPictureMode ? ' viewer-image-picture-mode' : ''}`
  const viewerStageClassName = `viewer-stage viewer-stage-${fitMode}${isPictureMode ? ' viewer-stage-picture-mode' : ''}`
  const viewerCanvasClassName = `viewer-canvas viewer-canvas-${fitMode}${isPictureMode ? ' viewer-canvas-picture-mode' : ''}`
  const customPixelWidth = naturalImageSize.width > 0 ? `${Math.round((naturalImageSize.width * customZoomPercent) / 100)}px` : `${customZoomPercent}%`
  const viewerImageStyle = fitMode === 'custom'
    ? { width: customPixelWidth, height: 'auto', maxWidth: 'none', maxHeight: 'none' }
    : undefined
  const pictureModeImageStyle = (() => {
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
  })()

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
        <h1>Picture Browser</h1>
        <p>Open a local folder or network share to browse images.</p>
        <p>Use Left and Right arrow keys to move between pictures.</p>
        <p className="empty-state-hint">Or drag and drop a folder here</p>
      </div>
    )
  }

  const transitionStyle = isSlideshowPlaying && slideshowTransition !== 'none'
    ? {
        transition: `opacity ${slideshowTransitionMs}ms ease-in-out, transform ${slideshowTransitionMs}ms ease-in-out`,
        willChange: 'opacity, transform' as const,
      }
    : {}

  const crossfadeStyle = slideshowTransition === 'crossfade' && isTransitioning
    ? { opacity: 0 }
    : { opacity: 1 }

  const slideStyle = slideshowTransition === 'slide' && isTransitioning
    ? { transform: 'translateX(-100%)' }
    : { transform: 'translateX(0)' }

  return (
    <>
      <div
        ref={viewerStageRef}
        className={viewerStageClassName}
        onWheel={onWheel}
        onMouseDown={onMouseDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        role="region"
        aria-label="Image viewer"
        aria-live="polite"
      >
        <div className={viewerCanvasClassName}>
          {isSlideshowPlaying && slideshowTransition !== 'none' && prevImageUrl && prevImageUrl !== selectedImageUrl ? (
            <>
              <img
                className={viewerClassName}
                style={{ ...pictureModeImageStyle, ...transitionStyle, ...crossfadeStyle, ...slideStyle, position: 'absolute', top: 0, left: 0 }}
                src={prevImageUrl}
                alt={selectedImage.name}
                draggable={false}
                decoding="async"
              />
              <img
                ref={viewerImageRef}
                className={viewerClassName}
                style={{ ...pictureModeImageStyle, ...transitionStyle, opacity: slideshowTransition === 'crossfade' ? 0 : 1, transform: slideshowTransition === 'slide' ? 'translateX(100%)' : 'translateX(0)', position: 'absolute', top: 0, left: 0 }}
                src={selectedImageUrl}
                alt={selectedImage.name}
                draggable={false}
                decoding="async"
                fetchPriority="high"
                onLoad={onImageLoad}
                onError={onImageError}
                onDragStart={(event) => event.preventDefault()}
              />
            </>
          ) : (
            <img
              ref={viewerImageRef}
              className={viewerClassName}
              style={pictureModeImageStyle}
              src={selectedImageUrl}
              alt={selectedImage.name}
              draggable={false}
              decoding="async"
              fetchPriority="high"
              onLoad={onImageLoad}
              onError={onImageError}
              onDragStart={(event) => event.preventDefault()}
            />
          )}
          {isImageLoading ? (
            <div className="viewer-loading">
              <div className="viewer-loading-spinner" />
            </div>
          ) : null}
        </div>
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
          const imageName = selectedImage.name.replace(/\.[^/.]+$/, '')
          const tagEntry = tagIndex.images[imageName]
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
