import { app, nativeImage } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { getContentCacheKey, readCachedFile, writeCachedFile } from './disk-cache.js'
import { mapWithConcurrency, normaliseCachePath } from './utils.js'

// Thumbnails are generated at one canonical size regardless of the size
// selected in the UI: the browser scales them down losslessly, and a single
// cache entry per file means switching thumbnail size never regenerates the
// entire cache. Canonical is the largest UI size so downscaling always has
// enough pixels.
export const THUMBNAIL_CANONICAL_WIDTH = 192
export const THUMBNAIL_CANONICAL_HEIGHT = 144

// Concurrent requests for the same thumbnail share one decode instead of
// generating twice.
const inflightThumbnails = new Map<string, Promise<Buffer>>()

// Returns the JPEG bytes for a thumbnail of `filePath`, reading from the
// on-disk cache when possible and writing through on a miss.
export function getThumbnailJpeg(filePath: string): Promise<Buffer> {
  const key = normaliseCachePath(filePath)
  const inflight = inflightThumbnails.get(key)
  if (inflight) {
    return inflight
  }
  const generation = generateThumbnailJpeg(filePath).finally(() => {
    inflightThumbnails.delete(key)
  })
  inflightThumbnails.set(key, generation)
  return generation
}

async function generateThumbnailJpeg(filePath: string): Promise<Buffer> {
  const stats = await fs.stat(filePath)
  const cacheKey = getThumbnailCacheKey(filePath, stats.mtimeMs, stats.size)

  const cached = await readCachedThumbnail(cacheKey)
  if (cached) {
    return cached
  }

  try {
    const jpeg = await sharp(filePath)
      .rotate()
      .resize(THUMBNAIL_CANONICAL_WIDTH, THUMBNAIL_CANONICAL_HEIGHT, { fit: 'inside', withoutEnlargement: true })
      .keepIccProfile()
      .jpeg({ quality: 80 })
      .toBuffer()
    if (jpeg.length > 0) {
      void writeCachedThumbnail(cacheKey, jpeg)
      return jpeg
    }
  } catch (error) {
    // Fall back to Chromium's nativeImage decoder for formats libvips cannot
    // decode (e.g. BMP) or mocked paths in unit tests. Log unexpected fallbacks
    // so a broken sharp/asarUnpack load in a packaged build never degrades
    // orientation & ICC silently.
    if (path.extname(filePath).toLowerCase() !== '.bmp') {
      console.warn('sharp thumbnail decode failed, falling back to nativeImage:', filePath, error)
    }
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
  return getContentCacheKey(filePath, mtime, size)
}

export function readCachedThumbnail(cacheKey: string): Promise<Buffer | null> {
  return readCachedFile(getThumbnailCacheDir(), cacheKey)
}

export function writeCachedThumbnail(cacheKey: string, jpeg: Buffer): Promise<void> {
  return writeCachedFile(getThumbnailCacheDir(), cacheKey, jpeg, 'thumbnail')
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
