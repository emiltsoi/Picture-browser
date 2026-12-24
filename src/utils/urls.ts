import type { ImageItem } from '../types'

// Custom protocol URLs served by the Electron main process (see
// electron/main.ts). The path rides in a `?path=` query param because standard
// URL parsing would resolve `..`/`.` segments out of a pathname.
// Originals carry the same content identity as thumbnails and previews:
// without it, replacing a file on disk left the viewer showing stale bytes
// from Chromium's memory cache for the rest of the session, because the
// URL (the cache key) never changed.
export function getImageFileUrl(filePath: string, modifiedTime?: number, size?: number): string {
  // != null, not truthy: zero is real content identity. Zip extraction and
  // some network filesystems produce epoch-0 mtimes, and a zero-byte file is
  // still a distinct file — treating zero as absent would strip versioning
  // and reopen the stale-bytes risk for exactly those files.
  const version = modifiedTime != null ? `&v=${modifiedTime}` : ''
  const sizeParam = size != null ? `&sz=${size}` : ''
  return `pbimg://local/?path=${encodeURIComponent(filePath)}${version}${sizeParam}`
}

// Thumbnails are canonical-sized server-side (see electron/thumbnail-cache.ts),
// so the URL carries no dimensions: switching thumbnail size in the UI only
// changes CSS scaling and never invalidates memory or disk caches.
//
// The v/sz params carry the scan-observed content identity (mtime + size).
// They make the URL content-addressed — immutable caching is safe because
// overwritten content means a new URL — and they let the main process serve
// cache hits without touching the original file at all: zero filesystem
// roundtrips per image, which is the difference between instant and laggy
// browsing on high-latency network drives.
export function getThumbnailUrl(image: ImageItem): string {
  return `pbthumb://local/?path=${encodeURIComponent(image.path)}&v=${image.modifiedTime}&sz=${image.size}`
}

// Screen-size preview served by the main process (see electron/preview-cache.ts).
// Falls back to original bytes server-side when no preview can be produced.
export function getPreviewUrl(filePath: string, modifiedTime?: number, size?: number): string {
  const version = modifiedTime != null ? `&v=${modifiedTime}` : ''
  const sizeParam = size != null ? `&sz=${size}` : ''
  return `pbprev://local/?path=${encodeURIComponent(filePath)}${version}${sizeParam}`
}
