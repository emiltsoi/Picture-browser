import { describe, it, expect, vi, beforeEach } from 'vitest'
import { promises as fs } from 'node:fs'
import { imageSize } from 'image-size'
import { getImageDimensions, loadImageDimensions, readImageItem, scanDirectory } from '../../electron/scan.js'

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  const promises = {
    stat: vi.fn(),
    readdir: vi.fn(),
  }
  return {
    ...actual,
    promises,
    default: { ...actual.default, promises },
  }
})

vi.mock('image-size', () => {
  const imageSize = vi.fn(
    (_filePath: string, callback: (err: Error | null, result?: { width: number; height: number }) => void) =>
      callback(null, { width: 1920, height: 1080 })
  )
  return { imageSize, default: { imageSize } }
})

const mockFs = vi.mocked(fs)
const mockImageSize = vi.mocked(imageSize)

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
})

describe('readImageItem', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns an ImageItem with computed resolution and mime type', async () => {
    mockFs.stat.mockResolvedValue(fileStats as never)

    const item = await readImageItem('/img/photo.jpg', true)

    expect(item).toEqual({
      path: '/img/photo.jpg',
      name: 'photo.jpg',
      size: 2048,
      modifiedTime: 1700000000000,
      width: 1920,
      height: 1080,
      resolution: 1920 * 1080,
      mimeType: 'image/jpeg',
      isAnimated: false,
    })
  })

  it('marks gif and webp files as animated', async () => {
    mockFs.stat.mockResolvedValue(fileStats as never)

    expect((await readImageItem('/img/anim.gif', true))?.isAnimated).toBe(true)
    expect((await readImageItem('/img/anim.webp', true))?.isAnimated).toBe(true)
    expect((await readImageItem('/img/still.png', true))?.isAnimated).toBe(false)
  })

  it('returns null for non-image extensions without reading dimensions', async () => {
    mockFs.stat.mockResolvedValue(fileStats as never)

    expect(await readImageItem('/img/notes.txt', true)).toBeNull()
    expect(await readImageItem('/img/notes.jpg.txt', true)).toBeNull()
    expect(mockImageSize).not.toHaveBeenCalled()
  })

  it('matches extensions case-insensitively', async () => {
    mockFs.stat.mockResolvedValue(fileStats as never)

    const item = await readImageItem('/img/PHOTO.JPG', true)

    expect(item?.mimeType).toBe('image/jpeg')
  })

  it('returns null when the path is not a file', async () => {
    mockFs.stat.mockResolvedValue(dirStats as never)

    expect(await readImageItem('/img/subdir.png', true)).toBeNull()
    expect(mockImageSize).not.toHaveBeenCalled()
  })

  it('returns null when stat fails', async () => {
    mockFs.stat.mockRejectedValue(new Error('ENOENT'))

    expect(await readImageItem('/img/missing.jpg', true)).toBeNull()
  })

  it('skips dimension reading when includeDimensions is false', async () => {
    mockFs.stat.mockResolvedValue(fileStats as never)

    const item = await readImageItem('/img/photo.png', false)

    expect(item).not.toBeNull()
    expect(item?.width).toBeNull()
    expect(item?.height).toBeNull()
    expect(item?.resolution).toBeNull()
    expect(mockImageSize).not.toHaveBeenCalled()
  })

  it('returns null dimensions when image-size fails but still returns the item', async () => {
    mockFs.stat.mockResolvedValue(fileStats as never)
    mockImageSize.mockImplementationOnce((_p: string, cb: (err: Error | null) => void) =>
      cb(new Error('corrupt'))
    )

    const item = await readImageItem('/img/broken.jpg', true)

    expect(item).not.toBeNull()
    expect(item?.width).toBeNull()
    expect(item?.height).toBeNull()
    expect(item?.resolution).toBeNull()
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

  it('returns only image files from the directory', async () => {
    mockFs.stat.mockImplementation(async (p: string) =>
      (p === '/dir' ? dirStats : fileStats) as never
    )
    mockFs.readdir.mockResolvedValue([
      dirent('a.jpg'),
      dirent('notes.txt'),
      dirent('b.PNG'),
      dirent('anim.gif'),
    ] as never)

    const items = await scanDirectory('/dir')

    expect(items.map((i) => i.name).sort()).toEqual(['a.jpg', 'anim.gif', 'b.PNG'])
    // Scan is stat-only — dimensions fill lazily via loadImageDimensions.
    for (const item of items) {
      expect(item.resolution).toBeNull()
    }
    expect(mockImageSize).not.toHaveBeenCalled()
  })

  it('ignores subdirectory entries', async () => {
    mockFs.stat.mockImplementation(async (p: string) =>
      (p === '/dir' ? dirStats : fileStats) as never
    )
    mockFs.readdir.mockResolvedValue([dirent('photo.jpg'), dirent('subdir', false)] as never)

    const items = await scanDirectory('/dir')

    expect(items.map((i) => i.name)).toEqual(['photo.jpg'])
  })

  it('skips files whose stat fails instead of rejecting', async () => {
    mockFs.stat.mockImplementation(async (p: string) => {
      if (p === '/dir') return dirStats as never
      if (String(p).endsWith('bad.jpg')) throw new Error('ENOENT')
      return fileStats as never
    })
    mockFs.readdir.mockResolvedValue([dirent('good.jpg'), dirent('bad.jpg')] as never)

    const items = await scanDirectory('/dir')

    expect(items.map((i) => i.name)).toEqual(['good.jpg'])
  })

  it('returns an empty array for a directory with no images', async () => {
    mockFs.stat.mockImplementation(async (p: string) =>
      (p === '/dir' ? dirStats : fileStats) as never
    )
    mockFs.readdir.mockResolvedValue([dirent('readme.md'), dirent('data.json')] as never)

    await expect(scanDirectory('/dir')).resolves.toEqual([])
  })
})

describe('loadImageDimensions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns dimensions for each path', async () => {
    const results = await loadImageDimensions(['/img/a.jpg', '/img/b.jpg'])

    expect(results).toEqual([
      { path: '/img/a.jpg', width: 1920, height: 1080 },
      { path: '/img/b.jpg', width: 1920, height: 1080 },
    ])
    expect(mockImageSize).toHaveBeenCalledTimes(2)
  })

  it('returns null dimensions for unreadable files', async () => {
    mockImageSize.mockImplementation((_p: string, cb: (err: Error | null, r?: { width: number; height: number }) => void) =>
      cb(null, { width: 1920, height: 1080 })
    )
    mockImageSize.mockImplementationOnce((_p: string, cb: (err: Error | null) => void) =>
      cb(new Error('unreadable'))
    )

    const results = await loadImageDimensions(['/img/bad.jpg', '/img/good.jpg'])

    expect(results[0]).toEqual({ path: '/img/bad.jpg', width: null, height: null })
    expect(results[1]).toEqual({ path: '/img/good.jpg', width: 1920, height: 1080 })
  })

  it('handles an empty list', async () => {
    await expect(loadImageDimensions([])).resolves.toEqual([])
  })
})
