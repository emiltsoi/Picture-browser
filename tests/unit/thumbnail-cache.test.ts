import { describe, it, expect, vi, beforeEach } from 'vitest'
import { promises as fs } from 'node:fs'
import { app, nativeImage } from 'electron'
import path from 'node:path'
import {
  getThumbnailCacheDir,
  getThumbnailCacheKey,
  readCachedThumbnail,
  writeCachedThumbnail,
  cleanupThumbnailCache,
  getThumbnailJpeg,
} from '../../electron/thumbnail-cache.js'

vi.mock('electron', () => {
  const electron = {
    app: {
      getPath: vi.fn(() => '/mock/userdata'),
    },
    nativeImage: {
      createThumbnailFromPath: vi.fn(),
    },
  }
  return { ...electron, default: electron }
})

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  const promises = {
    stat: vi.fn(),
    readFile: vi.fn(),
    writeFile: vi.fn(),
    mkdir: vi.fn(),
    readdir: vi.fn(),
    unlink: vi.fn(),
  }
  return {
    ...actual,
    promises,
    default: { ...actual.default, promises },
  }
})

const mockFs = vi.mocked(fs)
const mockGetPath = vi.mocked(app.getPath)
const mockCreateThumbnailFromPath = vi.mocked(nativeImage.createThumbnailFromPath)

describe('Thumbnail Cache', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetPath.mockReturnValue('/mock/userdata')
  })

  describe('getThumbnailCacheDir', () => {
    it('returns the thumbs directory under userData', () => {
      expect(getThumbnailCacheDir()).toBe(path.join('/mock/userdata', 'thumbs'))
      expect(mockGetPath).toHaveBeenCalledWith('userData')
    })
  })

  describe('getThumbnailCacheKey', () => {
    it('generates consistent cache keys for same inputs', () => {
      const key1 = getThumbnailCacheKey('/path/to/image.jpg', 1234567890, 1024, 200, 200)
      const key2 = getThumbnailCacheKey('/path/to/image.jpg', 1234567890, 1024, 200, 200)
      expect(key1).toBe(key2)
    })

    it('generates a 64-character hex digest', () => {
      const key = getThumbnailCacheKey('/path/to/image.jpg', 1234567890, 1024, 200, 200)
      expect(key).toMatch(/^[0-9a-f]{64}$/)
    })

    it('generates different cache keys for different inputs', () => {
      const base = getThumbnailCacheKey('/path/to/image.jpg', 1234567890, 1024, 200, 200)
      expect(getThumbnailCacheKey('/path/to/other.jpg', 1234567890, 1024, 200, 200)).not.toBe(base)
      expect(getThumbnailCacheKey('/path/to/image.jpg', 999, 1024, 200, 200)).not.toBe(base)
      expect(getThumbnailCacheKey('/path/to/image.jpg', 1234567890, 2048, 200, 200)).not.toBe(base)
      expect(getThumbnailCacheKey('/path/to/image.jpg', 1234567890, 1024, 300, 300)).not.toBe(base)
    })
  })

  describe('readCachedThumbnail', () => {
    it('returns the JPEG buffer when the cache file exists', async () => {
      const jpeg = Buffer.from('fake-image-data')
      mockFs.readFile.mockResolvedValue(jpeg)

      const result = await readCachedThumbnail('abc123')

      expect(result).toBe(jpeg)
      expect(mockFs.readFile).toHaveBeenCalledWith(
        path.join(getThumbnailCacheDir(), 'abc123.jpg')
      )
    })

    it('returns null when the cache file does not exist', async () => {
      mockFs.readFile.mockRejectedValue(new Error('File not found'))

      const result = await readCachedThumbnail('nonexistent')

      expect(result).toBeNull()
    })
  })

  describe('writeCachedThumbnail', () => {
    it('writes the JPEG buffer to a .jpg cache file', async () => {
      const jpeg = Buffer.from('fake-image-data')
      mockFs.mkdir.mockResolvedValue(undefined)
      mockFs.writeFile.mockResolvedValue(undefined)

      await writeCachedThumbnail('abc123', jpeg)

      expect(mockFs.mkdir).toHaveBeenCalledWith(getThumbnailCacheDir(), { recursive: true })
      expect(mockFs.writeFile).toHaveBeenCalledWith(
        path.join(getThumbnailCacheDir(), 'abc123.jpg'),
        jpeg
      )
    })

    it('handles write errors gracefully', async () => {
      mockFs.mkdir.mockRejectedValue(new Error('Permission denied'))
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

      await expect(writeCachedThumbnail('abc123', Buffer.from('x'))).resolves.toBeUndefined()

      consoleSpy.mockRestore()
    })
  })

  describe('getThumbnailJpeg', () => {
    it('returns the cached JPEG buffer without generating a thumbnail on cache hit', async () => {
      const jpeg = Buffer.from('cached-jpeg')
      mockFs.stat.mockResolvedValue({ mtimeMs: 1234567890, size: 1024 } as never)
      mockFs.readFile.mockResolvedValue(jpeg)

      const result = await getThumbnailJpeg('/img/photo.jpg', 200, 200)

      expect(result).toBe(jpeg)
      expect(mockCreateThumbnailFromPath).not.toHaveBeenCalled()
      expect(mockFs.writeFile).not.toHaveBeenCalled()
    })

    it('generates, caches and returns the JPEG buffer on cache miss', async () => {
      const jpeg = Buffer.from('fresh-jpeg')
      const toJPEG = vi.fn(() => jpeg)
      mockFs.stat.mockResolvedValue({ mtimeMs: 1234567890, size: 1024 } as never)
      mockFs.readFile.mockRejectedValue(new Error('ENOENT'))
      mockCreateThumbnailFromPath.mockResolvedValue({ toJPEG } as never)
      mockFs.mkdir.mockResolvedValue(undefined)
      mockFs.writeFile.mockResolvedValue(undefined)

      const result = await getThumbnailJpeg('/img/photo.jpg', 200, 200)

      expect(result).toBe(jpeg)
      expect(mockCreateThumbnailFromPath).toHaveBeenCalledWith('/img/photo.jpg', { width: 200, height: 200 })
      expect(toJPEG).toHaveBeenCalledWith(80)

      const expectedKey = getThumbnailCacheKey('/img/photo.jpg', 1234567890, 1024, 200, 200)
      expect(mockFs.writeFile).toHaveBeenCalledWith(
        path.join(getThumbnailCacheDir(), `${expectedKey}.jpg`),
        jpeg
      )
    })
  })

  describe('cleanupThumbnailCache', () => {
    it('deletes cache files older than max age', async () => {
      const now = Date.now()
      const oldFile = 'old-cache.jpg'
      const newFile = 'new-cache.jpg'

      mockFs.readdir.mockResolvedValue([oldFile, newFile] as never)
      mockFs.stat
        .mockResolvedValueOnce({ mtimeMs: now - (31 * 24 * 60 * 60 * 1000) } as never) // 31 days old
        .mockResolvedValueOnce({ mtimeMs: now - (1 * 24 * 60 * 60 * 1000) } as never)  // 1 day old
      mockFs.unlink.mockResolvedValue(undefined)

      await cleanupThumbnailCache(30)

      expect(mockFs.unlink).toHaveBeenCalledTimes(1)
      expect(mockFs.unlink).toHaveBeenCalledWith(path.join(getThumbnailCacheDir(), oldFile))
    })

    it('keeps files within max age', async () => {
      mockFs.readdir.mockResolvedValue(['recent.jpg'] as never)
      mockFs.stat.mockResolvedValue({ mtimeMs: Date.now() } as never)

      await cleanupThumbnailCache(30)

      expect(mockFs.unlink).not.toHaveBeenCalled()
    })

    it('handles missing cache directory gracefully', async () => {
      mockFs.readdir.mockRejectedValue(new Error('Directory not found'))

      await expect(cleanupThumbnailCache()).resolves.toBeUndefined()
      expect(mockFs.unlink).not.toHaveBeenCalled()
    })
  })
})
