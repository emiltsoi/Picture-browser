import { describe, it, expect, vi, beforeEach } from 'vitest'
import { promises as fs } from 'node:fs'
import { imageSize } from 'image-size'
import path from 'node:path'
import {
  getImageDimensions,
  loadImageDimensions,
  loadMetadata,
  mapWithConcurrency,
  scanDirectory,
} from '../../electron/scan.js'
import { getCachedDimensions, setCachedDimensions } from '../../electron/metadata-cache.js'

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  const promises = {
    stat: vi.fn(),
    readdir: vi.fn(),
  }
  return {
    ...actual,
    promises,
    default: { ...actual, promises },
  }
})

vi.mock('image-size', () => {
  const imageSize = vi.fn(
    (_filePath: string, callback: (err: Error | null, result?: { width: number; height: number }) => void) =>
      callback(null, { width: 1920, height: 1080 })
  )
  return { imageSize, default: { imageSize } }
})

vi.mock('../../electron/metadata-cache.js', () => ({
  initMetadataCache: vi.fn(async () => {}),
  getCachedDimensions: vi.fn(() => null),
  setCachedDimensions: vi.fn(),
}))

const mockFs = vi.mocked(fs)
const mockImageSize = vi.mocked(imageSize)
const mockGetCachedDimensions = vi.mocked(getCachedDimensions)
const mockSetCachedDimensions = vi.mocked(setCachedDimensions)

const fileStats = { isFile: () => true, isDirectory: () => false, size: 2048, mtimeMs: 1700000000000 }
const dirStats = { isFile: () => false, isDirectory: () => true, size: 0, mtimeMs: 0 }

const dirent = (name: string, isFile = true) => ({ name, isFile: () => isFile, isDirectory: () => !isFile })

describe('getImageDimensions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns width and height from image-size', async () => {
    await expect(getImageDimensions('/img/photo.jpg')).resolves.toEqual({ width: 1920, height: 1080 })
    expect(mockImageSize).toHaveBeenCalledWith('/img/photo.jpg', expect.any(Function))
  })

  it('returns null dimensions when image-size fails', async () => {
    mockImageSize.mockImplementationOnce((_p: string, cb: (err: Error | null) => void) =>
      cb(new Error('unreadable'))
    )

    await expect(getImageDimensions('/img/broken.jpg')).resolves.toEqual({ width: null, height: null })
  })

  it.each([5, 6, 7, 8])('swaps width and height for EXIF orientation %i', async (orientation) => {
    mockImageSize.mockImplementationOnce((_p: string, cb: (err: Error | null, res?: { width: number; height: number; orientation: number }) => void) =>
      cb(null, { width: 400, height: 200, orientation })
    )

    await expect(getImageDimensions('/img/rotated.jpg')).resolves.toEqual({ width: 200, height: 400 })
  })

  it.each([1, 2, 3, 4])('keeps width and height unchanged for EXIF orientation %i', async (orientation) => {
    mockImageSize.mockImplementationOnce((_p: string, cb: (err: Error | null, res?: { width: number; height: number; orientation: number }) => void) =>
      cb(null, { width: 400, height: 200, orientation })
    )

    await expect(getImageDimensions('/img/normal.jpg')).resolves.toEqual({ width: 400, height: 200 })
  })
})

describe('scanDirectory', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('throws when the path is not a directory', async () => {
    mockFs.stat.mockResolvedValue({ isDirectory: () => false, isFile: () => true } as never)

    await expect(scanDirectory('/some/file.jpg')).rejects.toThrow('The selected path is not a directory.')
  })

  it('returns skeleton image items without per-file stats', async () => {
    mockFs.stat.mockResolvedValue(dirStats as never)
    mockFs.readdir.mockResolvedValue([
      dirent('a.jpg'),
      dirent('notes.txt'),
      dirent('b.PNG'),
      dirent('anim.gif'),
    ] as never)

    const items = await scanDirectory('/dir')

    expect(items.map((i) => i.name).sort()).toEqual(['a.jpg', 'anim.gif', 'b.PNG'])
    // Skeleton scan: metadata streams in afterwards via loadMetadata, so the
    // scan itself must not pay per-file stat or dimension costs.
    for (const item of items) {
      expect(item.size).toBe(0)
      expect(item.modifiedTime).toBe(0)
      expect(item.width).toBeNull()
      expect(item.height).toBeNull()
      expect(item.resolution).toBeNull()
    }
    expect(mockImageSize).not.toHaveBeenCalled()
    // Only the directory itself is stat-ed, never individual files.
    expect(mockFs.stat).toHaveBeenCalledTimes(1)
    expect(mockFs.stat).toHaveBeenCalledWith('/dir')
  })

  it('builds full paths and mime types', async () => {
    mockFs.stat.mockResolvedValue(dirStats as never)
    mockFs.readdir.mockResolvedValue([dirent('photo.jpg')] as never)

    const items = await scanDirectory('/dir')

    expect(items[0].path).toBe(path.join('/dir', 'photo.jpg'))
    expect(items[0].mimeType).toBe('image/jpeg')
  })

  it('marks gif and webp files as animated', async () => {
    mockFs.stat.mockResolvedValue(dirStats as never)
    mockFs.readdir.mockResolvedValue([dirent('anim.gif'), dirent('anim.webp'), dirent('still.png')] as never)

    const items = await scanDirectory('/dir')
    const byName = new Map(items.map((i) => [i.name, i]))

    expect(byName.get('anim.gif')?.isAnimated).toBe(true)
    expect(byName.get('anim.webp')?.isAnimated).toBe(true)
    expect(byName.get('still.png')?.isAnimated).toBe(false)
  })

  it('ignores subdirectory entries', async () => {
    mockFs.stat.mockResolvedValue(dirStats as never)
    mockFs.readdir.mockResolvedValue([dirent('photo.jpg'), dirent('subdir', false)] as never)

    const items = await scanDirectory('/dir')

    expect(items.map((i) => i.name)).toEqual(['photo.jpg'])
  })

  it('returns an empty array for a directory with no images', async () => {
    mockFs.stat.mockResolvedValue(dirStats as never)
    mockFs.readdir.mockResolvedValue([dirent('readme.md'), dirent('data.json')] as never)

    await expect(scanDirectory('/dir')).resolves.toEqual([])
  })
})

describe('loadMetadata', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetCachedDimensions.mockReturnValue(null)
  })

  it('returns stat data for each file', async () => {
    mockFs.stat.mockResolvedValue(fileStats as never)

    const results = await loadMetadata(['/img/a.jpg'])

    expect(results).toEqual([
      {
        path: '/img/a.jpg',
        size: 2048,
        modifiedTime: 1700000000000,
        width: null,
        height: null,
        mimeType: 'image/jpeg',
        isAnimated: false,
      },
    ])
  })

  it('attaches dimensions from the validated metadata cache', async () => {
    mockFs.stat.mockResolvedValue(fileStats as never)
    mockGetCachedDimensions.mockReturnValue({ width: 6000, height: 4000 })

    const results = await loadMetadata(['/img/a.jpg'])

    expect(mockGetCachedDimensions).toHaveBeenCalledWith('/img/a.jpg', 2048, 1700000000000)
    expect(results[0]).toMatchObject({ width: 6000, height: 4000 })
  })

  it('skips files whose stat fails instead of rejecting', async () => {
    mockFs.stat.mockImplementation(async (p) => {
      if (String(p).endsWith('bad.jpg')) throw new Error('ENOENT')
      return fileStats as never
    })

    const results = await loadMetadata(['/img/good.jpg', '/img/bad.jpg'])

    expect(results.map((r) => r.path)).toEqual(['/img/good.jpg'])
  })

  it('handles an empty list', async () => {
    await expect(loadMetadata([])).resolves.toEqual([])
  })
})

describe('loadImageDimensions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns dimensions for each path', async () => {
    mockFs.stat.mockResolvedValue(fileStats as never)

    const results = await loadImageDimensions(['/img/a.jpg', '/img/b.jpg'])

    expect(results).toEqual([
      { path: '/img/a.jpg', width: 1920, height: 1080 },
      { path: '/img/b.jpg', width: 1920, height: 1080 },
    ])
    expect(mockImageSize).toHaveBeenCalledTimes(2)
  })

  it('writes successful reads into the persistent metadata cache', async () => {
    mockFs.stat.mockResolvedValue(fileStats as never)

    await loadImageDimensions(['/img/a.jpg'])

    expect(mockSetCachedDimensions).toHaveBeenCalledWith('/img/a.jpg', 2048, 1700000000000, 1920, 1080)
  })

  it('does not cache or stat failed reads', async () => {
    mockFs.stat.mockResolvedValue(fileStats as never)
    mockImageSize.mockImplementationOnce((_p: string, cb: (err: Error | null) => void) =>
      cb(new Error('unreadable'))
    )

    const results = await loadImageDimensions(['/img/bad.jpg'])

    expect(results[0]).toEqual({ path: '/img/bad.jpg', width: null, height: null })
    expect(mockFs.stat).not.toHaveBeenCalled()
    expect(mockSetCachedDimensions).not.toHaveBeenCalled()
  })

  it('reuses stats recorded by loadMetadata without re-statting', async () => {
    mockFs.stat.mockResolvedValue(fileStats as never)
    mockGetCachedDimensions.mockReturnValue(null)
    await loadMetadata(['/img/reuse.jpg'])
    mockFs.stat.mockClear()

    await loadImageDimensions(['/img/reuse.jpg'])

    expect(mockFs.stat).not.toHaveBeenCalled()
    expect(mockSetCachedDimensions).toHaveBeenCalledWith('/img/reuse.jpg', 2048, 1700000000000, 1920, 1080)
  })

  it('bounds concurrent dimension reads to at most 64', async () => {
    let inflight = 0
    let peak = 0
    const prevImpl = mockImageSize.getMockImplementation()
    mockFs.stat.mockResolvedValue(fileStats as never)
    mockImageSize.mockImplementation((_p: string, cb: (err: Error | null, res?: { width: number; height: number }) => void) => {
      inflight++
      peak = Math.max(peak, inflight)
      setTimeout(() => {
        inflight--
        cb(null, { width: 100, height: 100 })
      }, 2)
    })

    try {
      const paths = Array.from({ length: 100 }, (_, i) => `/img/c-${i}.jpg`)
      await loadImageDimensions(paths)
      expect(peak).toBeLessThanOrEqual(64)
    } finally {
      if (prevImpl) {
        mockImageSize.mockImplementation(prevImpl)
      }
    }
  })

  it('still returns dimensions when the stat for caching fails', async () => {
    mockFs.stat.mockRejectedValue(new Error('ENOENT'))

    const results = await loadImageDimensions(['/img/a.jpg'])

    expect(results[0]).toEqual({ path: '/img/a.jpg', width: 1920, height: 1080 })
    expect(mockSetCachedDimensions).not.toHaveBeenCalled()
  })

  it('handles an empty list', async () => {
    await expect(loadImageDimensions([])).resolves.toEqual([])
  })
})

describe('mapWithConcurrency', () => {
  it('preserves result order', async () => {
    const results = await mapWithConcurrency([10, 20, 30], 2, async (n) => n * 2)

    expect(results).toEqual([20, 40, 60])
  })

  it('never exceeds the concurrency limit', async () => {
    let inflight = 0
    let peak = 0
    const results = await mapWithConcurrency(Array.from({ length: 50 }, (_, i) => i), 5, async () => {
      inflight++
      peak = Math.max(peak, inflight)
      await new Promise((resolve) => setTimeout(resolve, 5))
      inflight--
    })

    expect(results).toHaveLength(50)
    expect(peak).toBeLessThanOrEqual(5)
  })

  it('handles an empty list', async () => {
    await expect(mapWithConcurrency([], 4, async () => 1)).resolves.toEqual([])
  })
})
