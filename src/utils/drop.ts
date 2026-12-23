import { getParentDirectory } from './path'

const IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.webp',
  '.bmp',
  '.svg',
  '.tif',
  '.tiff',
])

export function isImageFileName(filePath: string): boolean {
  const match = /\.[a-z0-9]+$/i.exec(filePath)
  if (!match) {
    return false
  }
  return IMAGE_EXTENSIONS.has(match[0].toLowerCase())
}

export interface DropTarget {
  directory: string
  preferredFile?: string
}

// Classifies a dropped path for opening: image files open their containing
// folder with the file pre-selected; anything else is treated as a folder.
// (A non-image file fails in the scan with the standard error banner —
// indistinguishable from a folder without a filesystem roundtrip.)
export function classifyDroppedPath(filePath: string): DropTarget {
  if (isImageFileName(filePath)) {
    return { directory: getParentDirectory(filePath), preferredFile: filePath }
  }
  return { directory: filePath }
}
