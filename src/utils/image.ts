import type { ImageItem } from '../types'

export function getSelectedImageIndex(items: ImageItem[], filePath: string): number {
  const index = items.findIndex((item) => item.path === filePath)
  return index >= 0 ? index : 0
}
