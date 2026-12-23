import { describe, it, expect, vi, beforeEach } from 'vitest'
import { promises as fs } from 'node:fs'
import { app, nativeImage } from 'electron'
import path from 'node:path'
import {
  PREVIEW_LONG_EDGE,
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
    mkdir: vi.fn(),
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
      mockFs.readFile.mockResolvedValue(jpeg)

      await writeCachedPreview('key123', jpeg)
      expect(mockFs.writeFile).toHaveBeenCalledWith(path.join(getPreviewCacheDir(), 'key123.jpg'), jpeg)

      await expect(readCachedPreview('key123')).resolves.toBe(jpeg)
    })

    it('returns null for a missing cache entry', async () => {
      mockFs.readFile.mockRejectedValue(new Error('ENOENT'))

      await expect(readCachedPreview('nope')).resolves.toBeNull()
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
      mockCreateThumbnailFromPath.mockResolvedValue({ toJPEG, isEmpty: () => false } as never)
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
  })
})
