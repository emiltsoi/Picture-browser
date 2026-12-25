import type { CSSProperties } from 'react'
import { useEffect, useState } from 'react'
import type { FitMode, SlideshowTransition as SlideshowTransitionType } from '../types'
import { getRenderedImageSize } from '../utils/zoom'
import { getSlideTransform } from '../utils/slideshow'

interface Size {
  width: number
  height: number
}

interface OutgoingSnapshot {
  url: string
  naturalSize: Size
}

export interface SlideshowTransitionProps {
  displayUrl: string
  alt: string
  fitMode: FitMode
  customZoomPercent: number
  isPictureMode: boolean
  picturePan: { x: number; y: number }
  naturalImageSize: Size
  lastKnownNaturalSize: Size
  stageSize: Size | undefined
  slideshowTransition: Exclude<SlideshowTransitionType, 'none'>
  slideshowTransitionMs: number
  navigationDirection: 1 | -1
  imageLoadError: boolean
  viewerClassName: string
  showCheckerboard?: boolean
  pictureModeImageStyle: CSSProperties | undefined
  viewerImageRef: React.RefObject<HTMLImageElement>
  onImageLoad: (event: React.SyntheticEvent<HTMLImageElement>) => void
  onImageError: () => void
}

const ABSOLUTE_CENTER_STYLE: CSSProperties = {
  position: 'absolute',
  top: '50%',
  left: '50%',
}

function hasValidSize(size: Size): boolean {
  return size.width > 0 && size.height > 0
}

export default function SlideshowTransition({
  displayUrl,
  alt,
  fitMode,
  customZoomPercent,
  isPictureMode,
  picturePan,
  naturalImageSize,
  lastKnownNaturalSize,
  stageSize,
  slideshowTransition,
  slideshowTransitionMs,
  navigationDirection,
  imageLoadError,
  viewerClassName,
  showCheckerboard = false,
  pictureModeImageStyle,
  viewerImageRef,
  onImageLoad,
  onImageError,
}: SlideshowTransitionProps) {
  const [prev, setPrev] = useState<OutgoingSnapshot>({
    url: displayUrl,
    naturalSize: lastKnownNaturalSize,
  })
  const [outgoing, setOutgoing] = useState<OutgoingSnapshot | null>(null)
  // `animating` is false on the first frame of a transition (images mount in
  // their START state) then flipped to true on the next frame so CSS animates
  // to the END state.
  const [animating, setAnimating] = useState(false)

  // Capture the current image's real natural size once loaded so that when it
  // later becomes the outgoing image it keeps its own aspect ratio.
  useEffect(() => {
    if (
      prev.url === displayUrl &&
      hasValidSize(naturalImageSize) &&
      (prev.naturalSize.width !== naturalImageSize.width ||
        prev.naturalSize.height !== naturalImageSize.height)
    ) {
      setPrev({ url: displayUrl, naturalSize: naturalImageSize })
    }
  }, [displayUrl, prev.url, prev.naturalSize.width, prev.naturalSize.height, naturalImageSize])

  // Track outgoing URL + size cleanly in React state instead of reading or
  // mutating a ref during render (StrictMode-safe, zero first-frame flash).
  if (prev.url !== displayUrl) {
    const outgoingSize = hasValidSize(prev.naturalSize) ? prev.naturalSize : lastKnownNaturalSize
    setOutgoing(prev.url ? { url: prev.url, naturalSize: outgoingSize } : null)
    setAnimating(false)
    setPrev({ url: displayUrl, naturalSize: lastKnownNaturalSize })
  }

  // Drive the double-rAF START→END flip and clear `outgoing` when done.
  // Track BOTH outer and inner rAF IDs so cleanup cancels whichever is pending.
  useEffect(() => {
    if (!outgoing) {
      return
    }
    let raf1 = 0
    let raf2 = 0
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setAnimating(true)
      })
    })
    const timer = setTimeout(() => {
      setOutgoing(null)
      setAnimating(false)
    }, slideshowTransitionMs)
    return () => {
      if (raf1) cancelAnimationFrame(raf1)
      if (raf2) cancelAnimationFrame(raf2)
      clearTimeout(timer)
    }
  }, [outgoing, slideshowTransitionMs])

  if (!outgoing || !outgoing.url || outgoing.url === displayUrl) {
    if (imageLoadError) {
      return (
        <div className="viewer-error" role="alert">
          <p>Unable to display this image.</p>
          <p className="viewer-error-detail">The file may be corrupted or in an unsupported format.</p>
        </div>
      )
    }
    return (
      <img
        ref={viewerImageRef}
        className={viewerClassName}
        style={pictureModeImageStyle}
        src={displayUrl}
        alt={alt}
        draggable={false}
        decoding="async"
        onLoad={onImageLoad}
        onError={onImageError}
        onDragStart={(event) => event.preventDefault()}
      />
    )
  }

  const transitionStyle: CSSProperties = {
    transition: `opacity ${slideshowTransitionMs}ms ease-in-out, transform ${slideshowTransitionMs}ms ease-in-out`,
    willChange: 'opacity, transform',
  }

  // Outgoing image opacity for crossfade: starts at 1, animates to 0.
  const crossfadeStyle: CSSProperties =
    slideshowTransition === 'crossfade'
      ? { opacity: animating ? 0 : 1 }
      : { opacity: 1 }

  const slideTransformFor = (isEntering: boolean) =>
    slideshowTransition === 'slide'
      ? getSlideTransform(navigationDirection, isEntering, animating)
      : 'translate(-50%, -50%)'

  // For transitions, size each image from its OWN natural size so outgoing and
  // incoming images (which may have different aspect ratios) are not distorted.
  const getTransitionImageStyle = (isEntering: boolean): CSSProperties => {
    const incomingSize = hasValidSize(naturalImageSize) ? naturalImageSize : lastKnownNaturalSize
    const sizeToUse = isEntering ? incomingSize : outgoing.naturalSize
    const rendered = getRenderedImageSize(sizeToUse, fitMode, customZoomPercent, stageSize)
    const slideTransform = slideTransformFor(isEntering)

    const baseStyle: CSSProperties = { ...ABSOLUTE_CENTER_STYLE }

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
  const transitionImageClassName = `viewer-image${isPictureMode ? ' viewer-image-picture-mode' : ''}${showCheckerboard ? ' viewer-image-checkerboard' : ''}`

  return (
    <>
      {/* Incoming image underneath, always fully visible (the destination). */}
      <img
        ref={viewerImageRef}
        className={transitionImageClassName}
        style={{ ...getTransitionImageStyle(true), ...transitionStyle, opacity: 1 }}
        src={displayUrl}
        alt={alt}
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
        src={outgoing.url}
        alt={alt}
        draggable={false}
        decoding="async"
      />
    </>
  )
}
