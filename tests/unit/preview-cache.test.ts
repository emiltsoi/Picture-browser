import { describe, it, expect, vi, beforeEach } from 'vitest'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import { app, nativeImage } from 'electron'
import path from 'node:path'
import sharp from 'sharp'
import {
  PREVIEW_LONG_EDGE,
  cleanupPreviewCache,
  getPreviewCacheDir,
  getPreviewCacheKey,
  getPreviewJpeg,
  readCachedPreview,
  writeCachedPreview,
} from '../../electron/preview-cache.js'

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

describe('preview cache', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetPath.mockReturnValue('/mock/userdata')
  })

  describe('getPreviewCacheKey', () => {
    it('is stable for the same file identity', () => {
      expect(getPreviewCacheKey('/img/a.jpg', 1000, 2048)).toBe(getPreviewCacheKey('/img/a.jpg', 1000, 2048))
    })

    it('changes when content identity changes but ignores output dimensions', () => {
      const base = getPreviewCacheKey('/img/a.jpg', 1000, 2048)
      expect(getPreviewCacheKey('/img/a.jpg', 1001, 2048)).not.toBe(base)
      expect(getPreviewCacheKey('/img/a.jpg', 1000, 2049)).not.toBe(base)
      expect(getPreviewCacheKey('/img/b.jpg', 1000, 2048)).not.toBe(base)
    })
  })

  describe('readCachedPreview / writeCachedPreview', () => {
    it('round-trips jpeg bytes through the previews dir', async () => {
      const jpeg = Buffer.from('jpeg-bytes')
      mockFs.mkdir.mockResolvedValue(undefined)
      mockFs.writeFile.mockResolvedValue(undefined)
      mockFs.rename.mockResolvedValue(undefined)
      mockFs.readFile.mockResolvedValue(jpeg)

      await writeCachedPreview('key123', jpeg)
      const tmpPath = vi.mocked(mockFs.writeFile).mock.calls[0][0] as string
      expect(tmpPath).toContain('key123.jpg.tmp-')
      expect(mockFs.rename).toHaveBeenCalledWith(tmpPath, path.join(getPreviewCacheDir(), 'key123.jpg'))

      await expect(readCachedPreview('key123')).resolves.toBe(jpeg)
    })

    it('never writes a zero-length payload', async () => {
      await writeCachedPreview('key123', Buffer.alloc(0))

      expect(mockFs.writeFile).not.toHaveBeenCalled()
      expect(mockFs.rename).not.toHaveBeenCalled()
    })

    it('returns null for a missing cache entry', async () => {
      mockFs.readFile.mockRejectedValue(new Error('ENOENT'))

      await expect(readCachedPreview('nope')).resolves.toBeNull()
    })

    it('treats a zero-length cache entry as a miss and clears it', async () => {
      mockFs.readFile.mockResolvedValue(Buffer.alloc(0))
      mockFs.unlink.mockResolvedValue(undefined)

      await expect(readCachedPreview('corrupt')).resolves.toBeNull()
      expect(mockFs.unlink).toHaveBeenCalledWith(path.join(getPreviewCacheDir(), 'corrupt.jpg'))
    })
  })

  describe('getPreviewJpeg', () => {
    it('serves from cache without decoding when present', async () => {
      const jpeg = Buffer.from('cached')
      mockFs.stat.mockResolvedValue({ mtimeMs: 1000, size: 2048 } as never)
      mockFs.readFile.mockResolvedValue(jpeg)

      const result = await getPreviewJpeg('/img/a.jpg')

      expect(result).toBe(jpeg)
      expect(mockCreateThumbnailFromPath).not.toHaveBeenCalled()
    })

    it('generates a box-scaled preview and caches it on miss', async () => {
      const jpeg = Buffer.from('fresh')
      const toJPEG = vi.fn(() => jpeg)
      mockFs.stat.mockResolvedValue({ mtimeMs: 1000, size: 2048 } as never)
      mockFs.readFile.mockRejectedValue(new Error('ENOENT'))
      mockCreateThumbnailFromPath.mockResolvedValue({
        toJPEG,
        isEmpty: () => false,
        getSize: () => ({ width: 2560, height: 1707 }),
        resize: vi.fn(() => ({ toJPEG: vi.fn(() => Buffer.from('thumb')), isEmpty: () => false })),
      } as never)
      mockFs.mkdir.mockResolvedValue(undefined)
      mockFs.writeFile.mockResolvedValue(undefined)

      const result = await getPreviewJpeg('/img/a.jpg')

      expect(result).toBe(jpeg)
      // Square box: aspect is preserved and the long edge lands on PREVIEW_LONG_EDGE.
      expect(mockCreateThumbnailFromPath).toHaveBeenCalledWith('/img/a.jpg', {
        width: PREVIEW_LONG_EDGE,
        height: PREVIEW_LONG_EDGE,
      })
      expect(toJPEG).toHaveBeenCalledWith(85)
    })

    it('returns null when the file cannot be stat-ed', async () => {
      mockFs.stat.mockRejectedValue(new Error('ENOENT'))

      await expect(getPreviewJpeg('/img/gone.jpg')).resolves.toBeNull()
    })

    it('returns null when the image cannot be decoded', async () => {
      mockFs.stat.mockResolvedValue({ mtimeMs: 1000, size: 2048 } as never)
      mockFs.readFile.mockRejectedValue(new Error('ENOENT'))
      mockCreateThumbnailFromPath.mockRejectedValue(new Error('undecodable'))

      await expect(getPreviewJpeg('/img/broken.tif')).resolves.toBeNull()
    })

    it('returns null for an empty rasterization result', async () => {
      mockFs.stat.mockResolvedValue({ mtimeMs: 1000, size: 2048 } as never)
      mockFs.readFile.mockRejectedValue(new Error('ENOENT'))
      mockCreateThumbnailFromPath.mockResolvedValue({ isEmpty: () => true, toJPEG: vi.fn() } as never)

      await expect(getPreviewJpeg('/img/empty.svg')).resolves.toBeNull()
    })

    it('jointly derives the filmstrip thumbnail from the same decode', async () => {
      const resize = vi.fn(() => ({
        toJPEG: vi.fn(() => Buffer.from('thumb-bytes')),
        isEmpty: () => false,
      }))
      mockFs.stat.mockResolvedValue({ mtimeMs: 1000, size: 2048 } as never)
      mockFs.readFile.mockRejectedValue(new Error('ENOENT'))
      mockCreateThumbnailFromPath.mockResolvedValue({
        toJPEG: vi.fn(() => Buffer.from('preview-bytes')),
        isEmpty: () => false,
        getSize: () => ({ width: 2560, height: 1707 }),
        resize,
      } as never)
      mockFs.mkdir.mockResolvedValue(undefined)
      mockFs.writeFile.mockResolvedValue(undefined)

      await getPreviewJpeg('/img/a.jpg')

      // Aspect-preserving fit into the canonical thumbnail box: 192/2560 is
      // the tighter ratio, so height lands at 1707 * (192/2560) = 128.
      expect(resize).toHaveBeenCalledWith({ width: 192, height: 128, quality: 'good' })
      // Both cache entries written — one read of the original produced both,
      // reusing the exact same cache key hash.
      await vi.waitFor(() => expect(mockFs.writeFile).toHaveBeenCalledTimes(2))
      const expectedKey = getPreviewCacheKey('/img/a.jpg', 1000, 2048)
      const writtenPaths = mockFs.writeFile.mock.calls.map((call) => String(call[0]))
      expect(writtenPaths.some((p) => p.includes('previews') && p.includes(`${expectedKey}.jpg.tmp-`))).toBe(true)
      expect(writtenPaths.some((p) => p.includes('thumbs') && p.includes(`${expectedKey}.jpg.tmp-`))).toBe(true)
    })

    it('deduplicates concurrent generations using normalised paths', async () => {
      const jpeg = Buffer.from('shared-preview')
      let resolveDecode!: (value: unknown) => void
      mockFs.stat.mockResolvedValue({ mtimeMs: 1000, size: 2048 } as never)
      mockFs.readFile.mockRejectedValue(new Error('ENOENT'))
      mockFs.mkdir.mockResolvedValue(undefined)
      mockFs.writeFile.mockResolvedValue(undefined)
      mockFs.rename.mockResolvedValue(undefined)
      mockCreateThumbnailFromPath.mockReturnValue(
        new Promise((resolve) => {
          resolveDecode = resolve
        }) as never,
      )

      const first = getPreviewJpeg('/img/Same.jpg')
      const second = getPreviewJpeg(process.platform === 'win32' ? '/img/same.jpg' : '/img/Same.jpg')
      await vi.waitFor(() => expect(mockCreateThumbnailFromPath).toHaveBeenCalledTimes(1))

      resolveDecode({
        toJPEG: vi.fn(() => jpeg),
        isEmpty: () => false,
        getSize: () => ({ width: 2560, height: 1707 }),
        resize: vi.fn(() => ({ toJPEG: vi.fn(() => Buffer.from('t')), isEmpty: () => false })),
      })

      const [r1, r2] = await Promise.all([first, second])
      expect(r1).toBe(jpeg)
      expect(r2).toBe(jpeg)
      expect(mockCreateThumbnailFromPath).toHaveBeenCalledTimes(1)
    })

    it('still returns the preview when thumbnail derivation fails', async () => {
      const jpeg = Buffer.from('preview-bytes')
      mockFs.stat.mockResolvedValue({ mtimeMs: 1000, size: 2048 } as never)
      mockFs.readFile.mockRejectedValue(new Error('ENOENT'))
      mockCreateThumbnailFromPath.mockResolvedValue({
        toJPEG: vi.fn(() => jpeg),
        isEmpty: () => false,
        getSize: () => ({ width: 2560, height: 1707 }),
        resize: vi.fn(() => {
          throw new Error('resize exploded')
        }),
      } as never)
      mockFs.mkdir.mockResolvedValue(undefined)
      mockFs.writeFile.mockResolvedValue(undefined)

      await expect(getPreviewJpeg('/img/a.jpg')).resolves.toBe(jpeg)
    })

    it('rotates EXIF orientation 6 via sharp without upscaling and preserves ICC profile', async () => {
      const { promises: realFs } = await vi.importActual<typeof import('node:fs')>('node:fs')
      const tempDir = await realFs.mkdtemp(path.join(os.tmpdir(), 'pb-preview-sharp-'))
      const filePath = path.join(tempDir, 'orient6-p3.jpg')
      try {
        await sharp({
          create: { width: 400, height: 200, channels: 3, background: { r: 200, g: 50, b: 50 } },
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

        const result = await getPreviewJpeg(filePath)

        expect(result).not.toBeNull()
        expect(mockCreateThumbnailFromPath).not.toHaveBeenCalled()
        expect(result!.includes(Buffer.from('ICC_PROFILE'))).toBe(true)

        const meta = await sharp(result!).metadata()
        expect(meta.width).toBe(200)
        expect(meta.height).toBe(400)
        expect(meta.width!).toBeLessThan(meta.height!)
        expect(meta.orientation).toBeUndefined()

        // Jointly derived thumbnail should also be portrait and ICC-tagged.
        await vi.waitFor(() => expect(mockFs.writeFile).toHaveBeenCalledTimes(2))
        const thumbWrite = mockFs.writeFile.mock.calls.find((call) => String(call[0]).includes('thumbs'))
        expect(thumbWrite).toBeDefined()
        const thumbBuf = thumbWrite![1] as Buffer
        const thumbMeta = await sharp(thumbBuf).metadata()
        expect(thumbMeta.width!).toBeLessThan(thumbMeta.height!)
        expect(thumbBuf.includes(Buffer.from('ICC_PROFILE'))).toBe(true)
      } finally {
        await realFs.rm(tempDir, { recursive: true, force: true })
      }
    })
  })

  describe('cleanupPreviewCache', () => {
    function mockCacheDir(files: Array<{ name: string; mtimeMs: number; size: number }>) {
      mockFs.readdir.mockResolvedValue(files.map((f) => f.name) as never)
      mockFs.stat.mockImplementation((entryPath: unknown) => {
        const name = String(entryPath).split(/[\\/]/).pop()
        const file = files.find((f) => f.name === name)
        return Promise.resolve({ mtimeMs: file?.mtimeMs ?? 0, size: file?.size ?? 0 } as never)
      })
      mockFs.unlink.mockResolvedValue(undefined)
    }

    it('does nothing when the cache directory does not exist', async () => {
      mockFs.readdir.mockRejectedValue(new Error('ENOENT'))

      await expect(cleanupPreviewCache(100)).resolves.toBeUndefined()
      expect(mockFs.unlink).not.toHaveBeenCalled()
    })

    it('keeps everything when total size is under the cap', async () => {
      mockCacheDir([
        { name: 'a.jpg', mtimeMs: 1000, size: 40 },
        { name: 'b.jpg', mtimeMs: 2000, size: 40 },
      ])

      await cleanupPreviewCache(100)

      expect(mockFs.unlink).not.toHaveBeenCalled()
    })

    it('evicts oldest entries first until the cache fits the budget', async () => {
      mockCacheDir([
        { name: 'oldest.jpg', mtimeMs: 1000, size: 40 },
        { name: 'middle.jpg', mtimeMs: 2000, size: 40 },
        { name: 'newest.jpg', mtimeMs: 3000, size: 40 },
      ])

      // Total is 120; budget 80 → exactly the oldest 40 bytes must go.
      await cleanupPreviewCache(80)

      const unlinked = mockFs.unlink.mock.calls.map((call) => String(call[0]))
      expect(unlinked).toHaveLength(1)
      expect(unlinked[0]).toContain('oldest.jpg')
    })

    it('evicts multiple entries when needed and stops as soon as it fits', async () => {
      mockCacheDir([
        { name: 'a.jpg', mtimeMs: 1000, size: 50 },
        { name: 'b.jpg', mtimeMs: 2000, size: 50 },
        { name: 'c.jpg', mtimeMs: 3000, size: 50 },
        { name: 'd.jpg', mtimeMs: 4000, size: 50 },
      ])

      // Total 200; budget 100 → two oldest must go, two newest survive.
      await cleanupPreviewCache(100)

      const unlinked = mockFs.unlink.mock.calls.map((call) => String(call[0]))
      expect(unlinked).toHaveLength(2)
      expect(unlinked[0]).toContain('a.jpg')
      expect(unlinked[1]).toContain('b.jpg')
    })

    it('tolerates entries that vanish during scanning', async () => {
      mockFs.readdir.mockResolvedValue(['ghost.jpg', 'real.jpg'] as never)
      mockFs.stat.mockImplementation((entryPath: unknown) => {
        if (String(entryPath).includes('ghost')) {
          return Promise.reject(new Error('ENOENT'))
        }
        return Promise.resolve({ mtimeMs: 1000, size: 10 } as never)
      })

      await expect(cleanupPreviewCache(100)).resolves.toBeUndefined()
      expect(mockFs.unlink).not.toHaveBeenCalled()
    })
  })
})
