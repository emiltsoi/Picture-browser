import { promises as fs } from 'node:fs'
import path from 'node:path'
import { imageSize } from 'image-size'
import type { ImageItem } from './types.js'
import { SUPPORTED_EXTENSIONS } from './file-types.js'
import { getMimeType } from './utils.js'
import { getCachedDimensions, initMetadataCache, setCachedDimensions } from './metadata-cache.js'

// The sync imageSize() blocks the main process on disk I/O; the callback API is
// async and internally queued, so scans don't stall other IPC handlers.
export const imageSizeAsync = (filePath: string) =>
  new Promise<{ width?: number; height?: number }>((resolve, reject) => {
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

// Simple promise pool: at most `limit` invocations of `fn` in flight. High
// concurrency is what hides per-file latency on network shares — with serial
// roundtrips, latency is fixed so throughput only comes from parallelism.
export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const index = next++
      results[index] = await fn(items[index], index)
    }
  }
  const workerCount = Math.min(limit, items.length)
  await Promise.all(Array.from({ length: workerCount }, worker))
  return results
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

export interface MetadataResult {
  path: string
  size: number
  modifiedTime: number
  width: number | null
  height: number | null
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
      return {
        path: filePath,
        size: stats.size,
        modifiedTime: stats.mtimeMs,
        width: cached?.width ?? null,
        height: cached?.height ?? null,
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
// image-size's internal queue caps fs concurrency at 100, so callers can send
// large lists.
export async function loadImageDimensions(paths: string[]): Promise<ImageDimensionsResult[]> {
  await initMetadataCache()

  return Promise.all(
    paths.map(async (filePath) => {
      const { width, height } = await getImageDimensions(filePath)
      try {
        const stats = await fs.stat(filePath)
        if (width !== null && height !== null) {
          setCachedDimensions(filePath, stats.size, stats.mtimeMs, width, height)
        }
      } catch {
        // Stat failure only means this read won't be cached — still return it.
      }
      return { path: filePath, width, height }
    })
  )
}
