import type { ImageItem } from '../types'

/**
 * Orders images for background preview warming by distance from the current
 * position, biased forward: browsing is overwhelmingly sequential and forward,
 * so an image two steps ahead warms before one step behind.
 * Only preview-eligible images (raster, non-animated) are included — warming
 * anything else would transcode or decode for no benefit.
 */
export function previewWarmOrder(images: ImageItem[], centerIndex: number): ImageItem[] {
  const entries: { image: ImageItem; key: number; index: number }[] = []
  for (let index = 0; index < images.length; index++) {
    const image = images[index]
    if (index === centerIndex || image.isAnimated || image.mimeType === 'image/svg+xml') {
      continue
    }
    const distance = index - centerIndex
    // Forward distances count half: forward direction gets priority.
    entries.push({ image, key: distance >= 0 ? distance / 2 : -distance, index })
  }
  entries.sort((a, b) => a.key - b.key || a.index - b.index)
  return entries.map((entry) => entry.image)
}
