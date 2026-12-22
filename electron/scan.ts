import { promises as fs } from 'node:fs'
import path from 'node:path'
import { imageSize } from 'image-size'
import type { ImageItem } from './types.js'
import { SUPPORTED_EXTENSIONS } from './file-types.js'
import { getMimeType } from './utils.js'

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

export async function readImageItem(filePath: string, includeDimensions: boolean): Promise<ImageItem | null> {
  try {
    const stats = await fs.stat(filePath)
    if (!stats.isFile()) {
      return null
    }

    const extension = path.extname(filePath).toLowerCase()
    if (!SUPPORTED_EXTENSIONS.has(extension)) {
      return null
    }

    const { width, height } = includeDimensions ? await getImageDimensions(filePath) : { width: null, height: null }

    return {
      path: filePath,
      name: path.basename(filePath),
      size: stats.size,
      modifiedTime: stats.mtimeMs,
      width,
      height,
      resolution: width && height ? width * height : null,
      mimeType: getMimeType(extension),
      isAnimated: extension === '.gif' || extension === '.webp',
    }
  } catch {
    return null
  }
}

export async function scanDirectory(directoryPath: string) {
  const stats = await fs.stat(directoryPath)
  if (!stats.isDirectory()) {
    throw new Error('The selected path is not a directory.')
  }

  const entries = await fs.readdir(directoryPath, { withFileTypes: true })
  const filePaths = entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(directoryPath, entry.name))

  // Stat-only scan (no dimension reads): opening large folders stays fast.
  // Dimensions fill in lazily via loadImageDimensions after the list renders.
  const imageItems: (ImageItem | null)[] = new Array(filePaths.length)
  const batchSize = 20

  for (let i = 0; i < filePaths.length; i += batchSize) {
    const batch = filePaths.slice(i, i + batchSize)
    const batchResults = await Promise.all(batch.map((file) => readImageItem(file, false)))
    for (let j = 0; j < batchResults.length; j++) {
      imageItems[i + j] = batchResults[j]
    }
    await new Promise((resolve) => setImmediate(resolve))
  }

  return imageItems.filter((item): item is ImageItem => item !== null)
}

export interface ImageDimensionsResult {
  path: string
  width: number | null
  height: number | null
}

// Header-only dimension reads for a batch of known image files. image-size's
// internal queue caps fs concurrency at 100, so callers can send large lists.
export async function loadImageDimensions(paths: string[]): Promise<ImageDimensionsResult[]> {
  return Promise.all(
    paths.map(async (filePath) => {
      const { width, height } = await getImageDimensions(filePath)
      return { path: filePath, width, height }
    })
  )
}
