import { promises as fs } from 'node:fs'
import path from 'node:path'
import { imageSize } from 'image-size'
import type { ImageItem } from './types.js'
import { SUPPORTED_EXTENSIONS } from './file-types.js'
import { getMimeType, mapWithConcurrency, normaliseCachePath } from './utils.js'
import { getCachedDimensions, initMetadataCache, setCachedDimensions } from './metadata-cache.js'

// Re-exported for callers that imported the pool from here before it moved
// into utils; the implementation lives in utils so the caches can share it.
export { mapWithConcurrency } from './utils.js'

// The sync imageSize() blocks the main process on disk I/O; the callback API is
// async and internally queued, so scans don't stall other IPC handlers.
export const imageSizeAsync = (filePath: string) =>
  new Promise<{ width?: number; height?: number; orientation?: number }>((resolve, reject) => {
    imageSize(filePath, (err, result) => {
      if (err || !result) {
        reject(err ?? new Error('Could not read image size'))
      } else {
        resolve(result)
      }
    })
  })

export async function getImageDimensions(filePath: string) {
  try {
    const dimensions = await imageSizeAsync(filePath)
    if (typeof dimensions.width === 'number' && typeof dimensions.height === 'number') {
      const orientation = dimensions.orientation
      const swapsDimensions = orientation === 5 || orientation === 6 || orientation === 7 || orientation === 8
      return {
        width: swapsDimensions ? dimensions.height : dimensions.width,
        height: swapsDimensions ? dimensions.width : dimensions.height,
      }
    }
    return {
      width: typeof dimensions.width === 'number' ? dimensions.width : null,
      height: typeof dimensions.height === 'number' ? dimensions.height : null,
    }
  } catch {
    return {
      width: null,
      height: null,
    }
  }
}

// Phase A of directory loading: names and paths only, no per-file I/O beyond
// the single readdir. The viewer needs nothing else to render and navigate, so
// first paint never waits on stats — metadata streams in afterwards via
// loadMetadata. Stat-dependent fields carry sentinel zeros until then.
export async function scanDirectory(directoryPath: string) {
  const stats = await fs.stat(directoryPath)
  if (!stats.isDirectory()) {
    throw new Error('The selected path is not a directory.')
  }

  const entries = await fs.readdir(directoryPath, { withFileTypes: true })
  const imageItems: ImageItem[] = []

  for (const entry of entries) {
    if (!entry.isFile()) {
      continue
    }
    const extension = path.extname(entry.name).toLowerCase()
    if (!SUPPORTED_EXTENSIONS.has(extension)) {
      continue
    }
    const filePath = path.join(directoryPath, entry.name)
    imageItems.push({
      path: filePath,
      name: entry.name,
      size: 0,
      modifiedTime: 0,
      width: null,
      height: null,
      resolution: null,
      mimeType: getMimeType(extension),
      isAnimated: extension === '.gif' || extension === '.webp',
      metadataPending: true,
    })
  }

  return imageItems
}

const STAT_CONCURRENCY = 128
const DIMENSIONS_CONCURRENCY = 64
const RECENT_STATS_MAX = 20000

const recentStats = new Map<string, { size: number; mtimeMs: number }>()

function recordRecentStat(filePath: string, size: number, mtimeMs: number): void {
  const key = normaliseCachePath(filePath)
  if (recentStats.has(key)) {
    recentStats.delete(key)
  } else if (recentStats.size >= RECENT_STATS_MAX) {
    const oldest = recentStats.keys().next().value
    if (oldest !== undefined) {
      recentStats.delete(oldest)
    }
  }
  recentStats.set(key, { size, mtimeMs })
}

function consumeRecentStat(filePath: string): { size: number; mtimeMs: number } | undefined {
  const key = normaliseCachePath(filePath)
  const stat = recentStats.get(key)
  if (stat) {
    recentStats.delete(key)
  }
  return stat
}

export interface MetadataResult {
  path: string
  size: number
  modifiedTime: number
  width: number | null
  height: number | null
  mimeType: string
  isAnimated: boolean
}

// Phase B: stat files at high concurrency and attach cached dimensions where
// the (size, mtime) validation matches. Files without a valid cache entry come
// back with null dimensions — the renderer fills those via loadImageDimensions,
// which is almost always an empty set on repeat visits.
export async function loadMetadata(paths: string[]): Promise<MetadataResult[]> {
  await initMetadataCache()

  const results = await mapWithConcurrency(paths, STAT_CONCURRENCY, async (filePath) => {
    try {
      const stats = await fs.stat(filePath)
      const cached = getCachedDimensions(filePath, stats.size, stats.mtimeMs)
      if (!cached) {
        recordRecentStat(filePath, stats.size, stats.mtimeMs)
      }
      const extension = path.extname(filePath).toLowerCase()
      return {
        path: filePath,
        size: stats.size,
        modifiedTime: stats.mtimeMs,
        width: cached?.width ?? null,
        height: cached?.height ?? null,
        mimeType: getMimeType(extension),
        isAnimated: extension === '.gif' || extension === '.webp',
      }
    } catch {
      return null
    }
  })

  return results.filter((result): result is MetadataResult => result !== null)
}

export interface ImageDimensionsResult {
  path: string
  width: number | null
  height: number | null
}

// Header-only dimension reads for cache misses. Results are written into the
// persistent metadata cache so this cost is paid exactly once per file, ever.
// Bounded concurrency avoids exhausting file descriptors on large lists.
export async function loadImageDimensions(paths: string[]): Promise<ImageDimensionsResult[]> {
  await initMetadataCache()

  return mapWithConcurrency(paths, DIMENSIONS_CONCURRENCY, async (filePath) => {
    const { width, height } = await getImageDimensions(filePath)
    if (width !== null && height !== null) {
      const recent = consumeRecentStat(filePath)
      if (recent) {
        setCachedDimensions(filePath, recent.size, recent.mtimeMs, width, height)
      } else {
        try {
          const stats = await fs.stat(filePath)
          setCachedDimensions(filePath, stats.size, stats.mtimeMs, width, height)
        } catch {
          // Stat failure only means this read won't be cached — still return it.
        }
      }
    }
    return { path: filePath, width, height }
  })
}
