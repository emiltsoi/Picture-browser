import type { FitMode, ImageItem } from '../types'
import { getImageFileUrl, getPreviewUrl } from './urls'

// Must match electron/preview-cache.ts — duplicated because the renderer
// bundle can't import electron modules.
export const PREVIEW_LONG_EDGE = 2560

// Dimensions the disk-cached preview will have for this image: box-scaled so
// the long edge is PREVIEW_LONG_EDGE, or null when natural dims aren't known.
function previewDimensions(image: ImageItem): { width: number; height: number } | null {
  const width = image.width ?? 0
  const height = image.height ?? 0
  if (width <= 0 || height <= 0) {
    return null
  }
  const scale = Math.min(1, PREVIEW_LONG_EDGE / Math.max(width, height))
  return { width: width * scale, height: height * scale }
}

const FALLBACK_STAGE = { width: 1920, height: 1080 }

// Decides whether displaying this image requires the original file rather
// than the fast disk-cached preview. Decode cost scales with pixels, so the
// preview is the default whenever it has enough resolution for how the image
// will be displayed — quality is identical to the eye at 1:1-or-less scaling.
//
// The original wins when:
// - the image is animated or vector (previews are static rasters)
// - the image is already small, so a re-encoded preview only loses quality
// - the display mode needs more pixels than the preview carries (zooming,
//   actual size, extreme aspect ratios stretched along one axis)
export function shouldUseOriginal(
  image: ImageItem,
  fitMode: FitMode,
  customZoomPercent: number,
  stageSize?: { width: number; height: number },
): boolean {
  if (image.isAnimated || image.mimeType === 'image/svg+xml') {
    return true
  }

  const naturalWidth = image.width ?? 0
  const naturalHeight = image.height ?? 0
  if (naturalWidth <= 0 || naturalHeight <= 0) {
    // Dims not yet streamed in — start on the fast path; the choice is
    // re-evaluated when metadata lands.
    return false
  }

  const longEdge = Math.max(naturalWidth, naturalHeight)
  if (longEdge <= PREVIEW_LONG_EDGE) {
    return true
  }

  const preview = previewDimensions(image)
  if (!preview) {
    return false
  }
  const stage = stageSize ?? FALLBACK_STAGE

  switch (fitMode) {
    case 'actual':
      return true
    case 'custom': {
      const zoom = customZoomPercent / 100
      return naturalWidth * zoom > preview.width || naturalHeight * zoom > preview.height
    }
    case 'fit-width':
      return preview.width < stage.width
    case 'fit-height':
      return preview.height < stage.height
    case 'fit-screen': {
      // The image is scaled to fit inside the stage; if that fit requires
      // upscaling beyond what the preview carries, use the original.
      const displayScale = Math.min(stage.width / naturalWidth, stage.height / naturalHeight)
      return naturalWidth * displayScale > preview.width || naturalHeight * displayScale > preview.height
    }
    default:
      return false
  }
}

export function getDisplayUrl(
  image: ImageItem,
  fitMode: FitMode,
  customZoomPercent: number,
  stageSize?: { width: number; height: number },
): string {
  return shouldUseOriginal(image, fitMode, customZoomPercent, stageSize)
    ? getImageFileUrl(image.path, image.modifiedTime, image.size)
    : getPreviewUrl(image.path, image.modifiedTime, image.size)
}

function pathParam(url: string): string | null {
  try {
    return new URL(url).searchParams.get('path')
  } catch {
    return null
  }
}

// True when the display URL is upgrading from a preview to the original bytes
// OF THE SAME IMAGE — the zoom-into-detail case. Swapping src directly blanks
// the img element until the much larger original streams and decodes, so the
// viewer preloads first and keeps the preview on screen meanwhile (same
// aspect ratio, so the interim is visually seamless bar sharpness).
export function isPreviewToOriginalUpgrade(currentUrl: string, nextUrl: string): boolean {
  if (!currentUrl.startsWith('pbprev:') || !nextUrl.startsWith('pbimg:')) {
    return false
  }
  const currentPath = pathParam(currentUrl)
  return currentPath !== null && currentPath === pathParam(nextUrl)
}
