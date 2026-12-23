import type { ImageItem } from '../types'

// Custom protocol URLs served by the Electron main process (see
// electron/main.ts). The path rides in a `?path=` query param because standard
// URL parsing would resolve `..`/`.` segments out of a pathname.
export function getImageFileUrl(filePath: string): string {
  return `pbimg://local/?path=${encodeURIComponent(filePath)}`
}

export function getThumbnailUrl(image: ImageItem, width: number, height: number): string {
  return `pbthumb://local/?path=${encodeURIComponent(image.path)}&w=${width}&h=${height}&v=${image.modifiedTime}`
}

// Screen-size preview served by the main process (see electron/preview-cache.ts).
// Falls back to original bytes server-side when no preview can be produced.
// The modifiedTime version param makes the URL content-addressed, which is
// what allows the main process to mark responses immutable: a file overwrite
// changes the mtime, hence the URL, hence never serves a stale cache entry.
export function getPreviewUrl(filePath: string, modifiedTime?: number): string {
  const version = modifiedTime ? `&v=${modifiedTime}` : ''
  return `pbprev://local/?path=${encodeURIComponent(filePath)}${version}`
}
