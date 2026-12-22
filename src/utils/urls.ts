import type { ImageItem } from '../types'

// Custom protocol URLs served by the Electron main process (see
// electron/main.ts). The path rides in a `?path=` query param because standard
// URL parsing would resolve `..`/`.` segments out of a pathname.
export function getImageFileUrl(filePath: string): string {
  return `pbimg://local/?path=${encodeURIComponent(filePath)}`
}

export function getThumbnailUrl(image: ImageItem, width: number, height: number): string {
  return `pbthumb://local/?path=${encodeURIComponent(image.path)}&w=${width}&h=${height}`
}
