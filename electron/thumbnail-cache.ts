import { app, nativeImage } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { writeFileAtomic } from './fs-utils.js'
import { mapWithConcurrency, normaliseCachePath } from './utils.js'

// Thumbnails are generated at one canonical size regardless of the size
// selected in the UI: the browser scales them down losslessly, and a single
// cache entry per file means switching thumbnail size never regenerates the
// entire cache. Canonical is the largest UI size so downscaling always has
// enough pixels.
export const THUMBNAIL_CANONICAL_WIDTH = 192
export const THUMBNAIL_CANONICAL_HEIGHT = 144

// Returns the JPEG bytes for a thumbnail of `filePath`, reading from the
// on-disk cache when possible and writing through on a miss.
export async function getThumbnailJpeg(filePath: string): Promise<Buffer> {
  const stats = await fs.stat(filePath)
  const cacheKey = getThumbnailCacheKey(filePath, stats.mtimeMs, stats.size)

  const cached = await readCachedThumbnail(cacheKey)
  if (cached) {
    return cached
  }

  const thumbnail = await nativeImage.createThumbnailFromPath(filePath, {
    width: THUMBNAIL_CANONICAL_WIDTH,
    height: THUMBNAIL_CANONICAL_HEIGHT,
  })
  // Undecodable files produce an empty image whose JPEG encoding is junk —
  // caching it would permanently poison the entry for this content identity.
  if (thumbnail.isEmpty()) {
    throw new Error(`Could not decode thumbnail for ${filePath}`)
  }
  const jpeg = thumbnail.toJPEG(80)
  void writeCachedThumbnail(cacheKey, jpeg)
  return jpeg
}

// Cache read keyed by scan-observed content identity (mtime + size carried in
// the request URL): zero filesystem roundtrips on the original — on network
// drives a full RTT saved per thumbnail served.
export function readThumbnailByIdentity(filePath: string, mtime: number, size: number): Promise<Buffer | null> {
  return readCachedThumbnail(getThumbnailCacheKey(filePath, mtime, size))
}

export function getThumbnailCacheDir() {
  return path.join(app.getPath('userData'), 'thumbs')
}

export function getThumbnailCacheKey(filePath: string, mtime: number, size: number) {
  const hash = crypto
    .createHash('sha256')
    .update(`${normaliseCachePath(filePath)}|${mtime}|${size}`)
    .digest('hex')
  return hash
}

export async function readCachedThumbnail(cacheKey: string): Promise<Buffer | null> {
  try {
    const cacheDir = getThumbnailCacheDir()
    const cachePath = path.join(cacheDir, `${cacheKey}.jpg`)
    const data = await fs.readFile(cachePath)
    if (data.length === 0) {
      // A zero-length entry is never a valid JPEG — treat it as a miss and
      // clear it so the next read doesn't pay for the validation again.
      void fs.unlink(cachePath).catch(() => {})
      return null
    }
    return data
  } catch {
    return null
  }
}

export async function writeCachedThumbnail(cacheKey: string, jpeg: Buffer): Promise<void> {
  if (jpeg.length === 0) {
    return // An empty payload is never a valid cache entry.
  }
  try {
    const cacheDir = getThumbnailCacheDir()
    await fs.mkdir(cacheDir, { recursive: true })
    await writeFileAtomic(path.join(cacheDir, `${cacheKey}.jpg`), jpeg)
  } catch (error) {
    console.error('Failed to cache thumbnail:', error)
  }
}

export async function cleanupThumbnailCache(maxAgeDays = 30): Promise<void> {
  try {
    const cacheDir = getThumbnailCacheDir()
    const entries = await fs.readdir(cacheDir)
    const now = Date.now()
    const maxAgeMs = maxAgeDays * 24 * 60 * 60 * 1000

    // Bounded concurrency: an unbounded Promise.all over tens of thousands of
    // entries exhausts the libuv threadpool on Windows and surfaces as EMFILE
    // inside the swallow below.
    await mapWithConcurrency(entries, 32, async (entry) => {
      const entryPath = path.join(cacheDir, entry)
      const stats = await fs.stat(entryPath)
      if (now - stats.mtimeMs > maxAgeMs) {
        await fs.unlink(entryPath)
      }
    })
  } catch {
    // Cache directory may not exist yet; ignore errors
  }
}
