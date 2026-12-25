import { describe, it, expect, vi, beforeEach } from 'vitest'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import { app, nativeImage } from 'electron'
import path from 'node:path'
import sharp from 'sharp'
import {
  getThumbnailCacheDir,
  getThumbnailCacheKey,
  readCachedThumbnail,
  writeCachedThumbnail,
  cleanupThumbnailCache,
  getThumbnailJpeg,
  THUMBNAIL_CANONICAL_WIDTH,
  THUMBNAIL_CANONICAL_HEIGHT,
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
    rename: vi.fn(),
    mkdir: vi.fn(),
    readdir: vi.fn(),
    unlink: vi.fn(),
  }
  return {
    ...actual,
    promises,
    default: { ...actual, promises },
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
      const key1 = getThumbnailCacheKey('/path/to/image.jpg', 1234567890, 1024)
      const key2 = getThumbnailCacheKey('/path/to/image.jpg', 1234567890, 1024)
      expect(key1).toBe(key2)
    })

    it('generates a 64-character hex digest', () => {
      const key = getThumbnailCacheKey('/path/to/image.jpg', 1234567890, 1024)
      expect(key).toMatch(/^[0-9a-f]{64}$/)
    })

    it('generates different cache keys for different content identity', () => {
      const base = getThumbnailCacheKey('/path/to/image.jpg', 1234567890, 1024)
      expect(getThumbnailCacheKey('/path/to/other.jpg', 1234567890, 1024)).not.toBe(base)
      expect(getThumbnailCacheKey('/path/to/image.jpg', 999, 1024)).not.toBe(base)
      expect(getThumbnailCacheKey('/path/to/image.jpg', 1234567890, 2048)).not.toBe(base)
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

    it('treats a zero-length cache entry as a miss and clears it', async () => {
      mockFs.readFile.mockResolvedValue(Buffer.alloc(0))
      mockFs.unlink.mockResolvedValue(undefined)

      const result = await readCachedThumbnail('corrupt-entry')

      expect(result).toBeNull()
      expect(mockFs.unlink).toHaveBeenCalledWith(
        path.join(getThumbnailCacheDir(), 'corrupt-entry.jpg')
      )
    })
  })

  describe('writeCachedThumbnail', () => {
    it('writes the JPEG buffer atomically: temp file then rename into place', async () => {
      const jpeg = Buffer.from('fake-image-data')
      mockFs.mkdir.mockResolvedValue(undefined)
      mockFs.writeFile.mockResolvedValue(undefined)
      mockFs.rename.mockResolvedValue(undefined)

      await writeCachedThumbnail('abc123', jpeg)

      const finalPath = path.join(getThumbnailCacheDir(), 'abc123.jpg')
      expect(mockFs.mkdir).toHaveBeenCalledWith(getThumbnailCacheDir(), { recursive: true })
      const tmpPath = vi.mocked(mockFs.writeFile).mock.calls[0][0] as string
      expect(tmpPath).toMatch(/abc123\.jpg\.tmp-[0-9a-f]{12}$/)
      expect(mockFs.writeFile).toHaveBeenCalledWith(tmpPath, jpeg)
      expect(mockFs.rename).toHaveBeenCalledWith(tmpPath, finalPath)
    })

    it('never writes a zero-length payload', async () => {
      await writeCachedThumbnail('abc123', Buffer.alloc(0))

      expect(mockFs.writeFile).not.toHaveBeenCalled()
      expect(mockFs.rename).not.toHaveBeenCalled()
    })

    it('handles write errors gracefully and retries mkdir after failure', async () => {
      mockGetPath.mockReturnValue('/mock/userdata-fail')
      mockFs.mkdir.mockRejectedValueOnce(new Error('Permission denied'))
      mockFs.writeFile.mockResolvedValue(undefined)
      mockFs.rename.mockResolvedValue(undefined)
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

      await expect(writeCachedThumbnail('abc123', Buffer.from('x'))).resolves.toBeUndefined()
      expect(mockFs.writeFile).not.toHaveBeenCalled()

      // Failed mkdir must not be memoized — next write retries and succeeds.
      mockFs.mkdir.mockResolvedValueOnce(undefined)
      await writeCachedThumbnail('abc123', Buffer.from('x'))
      expect(mockFs.mkdir).toHaveBeenCalledTimes(2)
      expect(mockFs.writeFile).toHaveBeenCalledTimes(1)

      consoleSpy.mockRestore()
    })
  })

  describe('getThumbnailJpeg', () => {
    it('returns the cached JPEG buffer without generating a thumbnail on cache hit', async () => {
      const jpeg = Buffer.from('cached-jpeg')
      mockFs.stat.mockResolvedValue({ mtimeMs: 1234567890, size: 1024 } as never)
      mockFs.readFile.mockResolvedValue(jpeg)

      const result = await getThumbnailJpeg('/img/photo.jpg')

      expect(result).toBe(jpeg)
      expect(mockCreateThumbnailFromPath).not.toHaveBeenCalled()
      expect(mockFs.writeFile).not.toHaveBeenCalled()
    })

    it('generates at canonical size, caches and returns the JPEG buffer on cache miss', async () => {
      const jpeg = Buffer.from('fresh-jpeg')
      const toJPEG = vi.fn(() => jpeg)
      mockFs.stat.mockResolvedValue({ mtimeMs: 1234567890, size: 1024 } as never)
      mockFs.readFile.mockRejectedValue(new Error('ENOENT'))
      mockCreateThumbnailFromPath.mockResolvedValue({ toJPEG, isEmpty: () => false } as never)
      mockFs.mkdir.mockResolvedValue(undefined)
      mockFs.writeFile.mockResolvedValue(undefined)
      mockFs.rename.mockResolvedValue(undefined)

      const result = await getThumbnailJpeg('/img/photo.jpg')

      expect(result).toBe(jpeg)
      expect(mockCreateThumbnailFromPath).toHaveBeenCalledWith('/img/photo.jpg', {
        width: THUMBNAIL_CANONICAL_WIDTH,
        height: THUMBNAIL_CANONICAL_HEIGHT,
      })
      expect(toJPEG).toHaveBeenCalledWith(80)

      const expectedKey = getThumbnailCacheKey('/img/photo.jpg', 1234567890, 1024)
      const finalPath = path.join(getThumbnailCacheDir(), `${expectedKey}.jpg`)
      // The cache write is fire-and-forget inside getThumbnailJpeg — wait for
      // it to reach the rename before asserting.
      await vi.waitFor(() => expect(mockFs.rename).toHaveBeenCalled())
      const tmpPath = vi.mocked(mockFs.writeFile).mock.calls[0][0] as string
      expect(tmpPath).toContain(`${expectedKey}.jpg.tmp-`)
      expect(mockFs.rename).toHaveBeenCalledWith(tmpPath, finalPath)
    })

    it('throws rather than caching when the thumbnail decodes empty', async () => {
      mockFs.stat.mockResolvedValue({ mtimeMs: 1234567890, size: 1024 } as never)
      mockFs.readFile.mockRejectedValue(new Error('ENOENT'))
      mockCreateThumbnailFromPath.mockResolvedValue({ toJPEG: vi.fn(), isEmpty: () => true } as never)

      await expect(getThumbnailJpeg('/img/broken.jpg')).rejects.toThrow()
      expect(mockFs.writeFile).not.toHaveBeenCalled()
    })

    it('deduplicates concurrent requests for the same thumbnail', async () => {
      const jpeg = Buffer.from('dedup-jpeg')
      let resolveDecode!: (value: unknown) => void
      mockFs.stat.mockResolvedValue({ mtimeMs: 1234567890, size: 1024 } as never)
      mockFs.readFile.mockRejectedValue(new Error('ENOENT'))
      mockFs.mkdir.mockResolvedValue(undefined)
      mockFs.writeFile.mockResolvedValue(undefined)
      mockFs.rename.mockResolvedValue(undefined)
      mockCreateThumbnailFromPath.mockReturnValue(
        new Promise((resolve) => {
          resolveDecode = resolve
        }) as never,
      )

      const first = getThumbnailJpeg('/img/Dedup.jpg')
      const second = getThumbnailJpeg(process.platform === 'win32' ? '/img/dedup.jpg' : '/img/Dedup.jpg')
      await vi.waitFor(() => expect(mockCreateThumbnailFromPath).toHaveBeenCalledTimes(1))

      resolveDecode({ toJPEG: vi.fn(() => jpeg), isEmpty: () => false })
      const [r1, r2] = await Promise.all([first, second])

      expect(r1).toBe(jpeg)
      expect(r2).toBe(jpeg)
      expect(mockCreateThumbnailFromPath).toHaveBeenCalledTimes(1)
    })

    it('rotates EXIF orientation 6 via sharp without upscaling and preserves ICC profile', async () => {
      const { promises: realFs } = await vi.importActual<typeof import('node:fs')>('node:fs')
      const tempDir = await realFs.mkdtemp(path.join(os.tmpdir(), 'pb-thumb-sharp-'))
      const filePath = path.join(tempDir, 'orient6-p3.jpg')
      try {
        await sharp({
          create: { width: 400, height: 200, channels: 3, background: { r: 30, g: 180, b: 90 } },
        })
          .jpeg()
          .withMetadata({ orientation: 6, icc: 'p3' })
          .toFile(filePath)

        const fileStat = await realFs.stat(filePath)
        mockFs.stat.mockResolvedValue(fileStat as never)
        mockFs.readFile.mockRejectedValue(new Error('ENOENT'))
        mockFs.mkdir.mockResolvedValue(undefined)
        mockFs.writeFile.mockResolvedValue(undefined)
        mockFs.rename.mockResolvedValue(undefined)

        const result = await getThumbnailJpeg(filePath)

        expect(mockCreateThumbnailFromPath).not.toHaveBeenCalled()
        expect(result.includes(Buffer.from('ICC_PROFILE'))).toBe(true)

        const meta = await sharp(result).metadata()
        expect(meta.width!).toBeLessThan(meta.height!)
        expect(meta.width!).toBeLessThanOrEqual(THUMBNAIL_CANONICAL_WIDTH)
        expect(meta.height!).toBeLessThanOrEqual(THUMBNAIL_CANONICAL_HEIGHT)
        expect(meta.orientation).toBeUndefined()
      } finally {
        await realFs.rm(tempDir, { recursive: true, force: true })
      }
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
