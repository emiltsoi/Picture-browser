import type { ImageItem } from '../types'

export function getSelectedImageIndex(items: ImageItem[], filePath: string): number {
  const index = items.findIndex((item) => item.path === filePath)
  return index >= 0 ? index : 0
}

export function getDisplaySelectedIndex(filteredImages: ImageItem[], selectedImagePath: string | undefined): number {
  if (!selectedImagePath) {
    return 0
  }
  const index = filteredImages.findIndex((img) => img.path === selectedImagePath)
  return Math.max(0, index)
}
