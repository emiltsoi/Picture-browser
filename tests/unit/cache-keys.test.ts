import { describe, it, expect, beforeEach, vi } from 'vitest'
import crypto from 'node:crypto'
import os from 'node:os'

vi.mock('electron', () => ({
  app: { getPath: (_name: string) => os.tmpdir() },
  nativeImage: { createThumbnailFromPath: vi.fn(async () => ({ isEmpty: () => false, toJPEG: () => Buffer.from('x') })) },
}))

import { getThumbnailCacheKey } from '../../electron/thumbnail-cache.js'
import { getPreviewCacheKey } from '../../electron/preview-cache.js'
import { getCachedDimensions, setCachedDimensions, resetMetadataCacheForTests } from '../../electron/metadata-cache.js'
import { normaliseCachePath } from '../../electron/utils.js'

// Windows paths are case-insensitive and separator-tolerant, so the same file
// reaches the caches under several spellings. Every cache key must collapse
// those to one entry, or the same file is decoded and stored twice.
describe('cache key normalisation', () => {
  beforeEach(() => {
    resetMetadataCacheForTests()
    vi.clearAllMocks()
  })

  it('normaliseCachePath folds case and resolves on win32, leaves POSIX alone', () => {
    const normalised = normaliseCachePath('C:\\Photos\\A.jpg')
    if (process.platform === 'win32') {
      expect(normalised).toBe('c:\\photos\\a.jpg')
    } else {
      expect(normalised).toBe('C:\\Photos\\A.jpg')
    }
  })

  it('thumbnail and preview keys collapse case variants of the same file', () => {
    if (process.platform !== 'win32') {
      return
    }
    expect(getThumbnailCacheKey('C:\\Photos\\A.jpg', 1000, 2048)).toBe(
      getThumbnailCacheKey('c:\\photos\\a.jpg', 1000, 2048),
    )
    expect(getPreviewCacheKey('C:\\Photos\\A.jpg', 1000, 2048)).toBe(
      getPreviewCacheKey('c:\\photos\\a.jpg', 1000, 2048),
    )
  })

  it('thumbnail keys still differ on content identity', () => {
    expect(getThumbnailCacheKey('/a.jpg', 1000, 2048)).not.toBe(getThumbnailCacheKey('/a.jpg', 1001, 2048))
    expect(getThumbnailCacheKey('/a.jpg', 1000, 2048)).not.toBe(getThumbnailCacheKey('/b.jpg', 1000, 2048))
  })

  it('metadata cache lookups hit across case variants', () => {
    setCachedDimensions('C:\\Photos\\A.jpg', 2048, 1000, 1920, 1080)
    expect(getCachedDimensions('c:\\photos\\a.jpg', 2048, 1000)).toEqual({ width: 1920, height: 1080 })
    expect(getCachedDimensions('C:\\PHOTOS\\A.JPG', 2048, 1000)).toEqual({ width: 1920, height: 1080 })
  })

  it('prefixes content cache keys with v2| to invalidate pre-sharp entries', () => {
    const filePath = '/img/a.jpg'
    const expected = crypto
      .createHash('sha256')
      .update(`v2|${normaliseCachePath(filePath)}|1000|2048`)
      .digest('hex')
    expect(getPreviewCacheKey(filePath, 1000, 2048)).toBe(expected)
    expect(getThumbnailCacheKey(filePath, 1000, 2048)).toBe(expected)
  })
})
