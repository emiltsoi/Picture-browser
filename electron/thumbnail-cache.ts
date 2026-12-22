import { app, nativeImage } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

// Returns the JPEG bytes for a thumbnail of `filePath`, reading from the
// on-disk cache when possible and writing through on a miss.
export async function getThumbnailJpeg(filePath: string, width: number, height: number): Promise<Buffer> {
  const stats = await fs.stat(filePath)
  const cacheKey = getThumbnailCacheKey(filePath, stats.mtimeMs, stats.size, width, height)

  const cached = await readCachedThumbnail(cacheKey)
  if (cached) {
    return cached
  }

  const thumbnail = await nativeImage.createThumbnailFromPath(filePath, { width, height })
  const jpeg = thumbnail.toJPEG(80)
  void writeCachedThumbnail(cacheKey, jpeg)
  return jpeg
}

export function getThumbnailCacheDir() {
  return path.join(app.getPath('userData'), 'thumbs')
}

export function getThumbnailCacheKey(filePath: string, mtime: number, size: number, width: number, height: number) {
  const hash = crypto
    .createHash('sha256')
    .update(`${filePath}|${mtime}|${size}|${width}|${height}`)
    .digest('hex')
  return hash
}

export async function readCachedThumbnail(cacheKey: string): Promise<Buffer | null> {
  try {
    const cacheDir = getThumbnailCacheDir()
    const cachePath = path.join(cacheDir, `${cacheKey}.jpg`)
    return await fs.readFile(cachePath)
  } catch {
    return null
  }
}

export async function writeCachedThumbnail(cacheKey: string, jpeg: Buffer): Promise<void> {
  try {
    const cacheDir = getThumbnailCacheDir()
    await fs.mkdir(cacheDir, { recursive: true })
    const cachePath = path.join(cacheDir, `${cacheKey}.jpg`)
    await fs.writeFile(cachePath, jpeg)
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

    await Promise.all(
      entries.map(async (entry) => {
        const entryPath = path.join(cacheDir, entry)
        const stats = await fs.stat(entryPath)
        if (now - stats.mtimeMs > maxAgeMs) {
          await fs.unlink(entryPath)
        }
      })
    )
  } catch {
    // Cache directory may not exist yet; ignore errors
  }
}
