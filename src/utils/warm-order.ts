import type { ImageItem } from '../types'
import { PREVIEW_LONG_EDGE } from './display'

/**
 * Orders images for background preview warming by distance from the current
 * position, biased forward: browsing is overwhelmingly sequential and forward,
 * so an image two steps ahead warms before one step behind.
 * Only preview-eligible images (raster, non-animated, metadata resolved, and
 * larger than PREVIEW_LONG_EDGE or with unknown dimensions) are included —
 * warming anything else would transcode or decode for no benefit.
 * When `limit` is finite and the list exceeds `limit * 3`, only the bounded
 * window `[centerIndex - limit, centerIndex + 2 * limit]` is scanned, which
 * is guaranteed to contain the closest `limit` items under the forward bias.
 */
export function previewWarmOrder(
  images: ImageItem[],
  centerIndex: number,
  limit = 150,
): ImageItem[] {
  if (limit <= 0) {
    return []
  }

  const useHorizon = Number.isFinite(limit) && images.length > limit * 3
  const start = useHorizon ? Math.max(0, centerIndex - limit) : 0
  const end = useHorizon ? Math.min(images.length, centerIndex + limit * 2 + 1) : images.length

  const entries: { image: ImageItem; key: number; index: number }[] = []
  for (let index = start; index < end; index++) {
    const image = images[index]
    const fitsWithoutPreview =
      image.width !== null &&
      image.height !== null &&
      image.width > 0 &&
      image.height > 0 &&
      Math.max(image.width, image.height) <= PREVIEW_LONG_EDGE
    if (
      index === centerIndex ||
      image.metadataPending === true ||
      image.isAnimated ||
      image.mimeType === 'image/svg+xml' ||
      fitsWithoutPreview
    ) {
      continue
    }
    const distance = index - centerIndex
    // Forward distances count half: forward direction gets priority.
    entries.push({ image, key: distance >= 0 ? distance / 2 : -distance, index })
  }
  entries.sort((a, b) => a.key - b.key || a.index - b.index)
  const limited = Number.isFinite(limit) ? entries.slice(0, limit) : entries
  return limited.map((entry) => entry.image)
}
