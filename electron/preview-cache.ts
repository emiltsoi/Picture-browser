import { app, nativeImage } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

// Screen-size preview cache: JPEGs scaled so the long edge is PREVIEW_LONG_EDGE.
// Decode cost scales with pixels — a ~6MP preview decodes ~6x faster than a
// 24MP original and its bitmap is small enough that Chromium's cache can hold
// dozens of them, which is what makes flipping through an album instant.
// Fit-mode browsing never needs more pixels than the viewport; the original is
// only required for actual-size/custom-zoom inspection (see shouldUseOriginal).
export const PREVIEW_LONG_EDGE = 2560
const PREVIEW_JPEG_QUALITY = 85

export function getPreviewCacheDir(): string {
  return path.join(app.getPath('userData'), 'previews')
}

// Keyed by identity of file content only — the output size is canonical,
// so unlike thumbnails there is one cache entry per file, ever.
export function getPreviewCacheKey(filePath: string, mtime: number, size: number): string {
  return crypto.createHash('sha256').update(`${filePath}|${mtime}|${size}`).digest('hex')
}

export async function readCachedPreview(cacheKey: string): Promise<Buffer | null> {
  try {
    return await fs.readFile(path.join(getPreviewCacheDir(), `${cacheKey}.jpg`))
  } catch {
    return null
  }
}

export async function writeCachedPreview(cacheKey: string, jpeg: Buffer): Promise<void> {
  try {
    const cacheDir = getPreviewCacheDir()
    await fs.mkdir(cacheDir, { recursive: true })
    await fs.writeFile(path.join(cacheDir, `${cacheKey}.jpg`), jpeg)
  } catch (error) {
    console.error('Failed to cache preview:', error)
  }
}

// Concurrent requests for the same file (typically a neighbor prefetch still
// in flight when the user navigates onto it) share one generation instead of
// decoding twice.
const inflightGenerations = new Map<string, Promise<Buffer | null>>()

// Returns the preview JPEG bytes, or null when the file can't be previewed
// (undecodable, or a format Chromium can't rasterize). Callers fall back to
// streaming the original. Box scaling in createThumbnailFromPath preserves
// aspect ratio, so passing a square box puts PREVIEW_LONG_EDGE on the long edge.
export function getPreviewJpeg(filePath: string): Promise<Buffer | null> {
  const inflight = inflightGenerations.get(filePath)
  if (inflight) {
    return inflight
  }
  const generation = generatePreviewJpeg(filePath).finally(() => {
    inflightGenerations.delete(filePath)
  })
  inflightGenerations.set(filePath, generation)
  return generation
}

async function generatePreviewJpeg(filePath: string): Promise<Buffer | null> {
  let stats
  try {
    stats = await fs.stat(filePath)
  } catch {
    return null
  }
  const cacheKey = getPreviewCacheKey(filePath, stats.mtimeMs, stats.size)

  const cached = await readCachedPreview(cacheKey)
  if (cached) {
    return cached
  }

  try {
    const preview = await nativeImage.createThumbnailFromPath(filePath, {
      width: PREVIEW_LONG_EDGE,
      height: PREVIEW_LONG_EDGE,
    })
    if (preview.isEmpty()) {
      return null
    }
    const jpeg = preview.toJPEG(PREVIEW_JPEG_QUALITY)
    void writeCachedPreview(cacheKey, jpeg)
    return jpeg
  } catch {
    return null
  }
}
