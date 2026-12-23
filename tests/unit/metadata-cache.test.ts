import { describe, it, expect, vi, beforeEach } from 'vitest'
import { promises as fs } from 'node:fs'
import { app } from 'electron'
import path from 'node:path'
import {
  getMetadataCachePath,
  getCachedDimensions,
  setCachedDimensions,
  flushMetadataCache,
  initMetadataCache,
  resetMetadataCacheForTests,
} from '../../electron/metadata-cache.js'

vi.mock('electron', () => {
  const electron = {
    app: {
      getPath: vi.fn(() => '/mock/userdata'),
    },
  }
  return { ...electron, default: electron }
})

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  const promises = {
    readFile: vi.fn(),
    writeFile: vi.fn(),
    mkdir: vi.fn(),
    rename: vi.fn(),
  }
  return {
    ...actual,
    promises,
    default: { ...actual.default, promises },
  }
})

const mockFs = vi.mocked(fs)
const mockGetPath = vi.mocked(app.getPath)

describe('metadata cache', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetMetadataCacheForTests()
    mockGetPath.mockReturnValue('/mock/userdata')
    // No on-disk snapshot by default.
    mockFs.readFile.mockRejectedValue(new Error('ENOENT'))
    mockFs.mkdir.mockResolvedValue(undefined)
    mockFs.writeFile.mockResolvedValue(undefined)
    mockFs.rename.mockResolvedValue(undefined)
  })

  describe('getCachedDimensions', () => {
    it('returns null for an unknown path', () => {
      expect(getCachedDimensions('/img/a.jpg', 100, 1000)).toBeNull()
    })

    it('returns dimensions when size and mtime match', () => {
      setCachedDimensions('/img/a.jpg', 100, 1000, 1920, 1080)

      expect(getCachedDimensions('/img/a.jpg', 100, 1000)).toEqual({ width: 1920, height: 1080 })
    })

    it('returns null when the file size changed', () => {
      setCachedDimensions('/img/a.jpg', 100, 1000, 1920, 1080)

      expect(getCachedDimensions('/img/a.jpg', 101, 1000)).toBeNull()
    })

    it('returns null when the mtime changed', () => {
      setCachedDimensions('/img/a.jpg', 100, 1000, 1920, 1080)

      expect(getCachedDimensions('/img/a.jpg', 100, 1001)).toBeNull()
    })

    it('overwrites an existing entry for the same path', () => {
      setCachedDimensions('/img/a.jpg', 100, 1000, 1920, 1080)
      setCachedDimensions('/img/a.jpg', 200, 2000, 800, 600)

      expect(getCachedDimensions('/img/a.jpg', 100, 1000)).toBeNull()
      expect(getCachedDimensions('/img/a.jpg', 200, 2000)).toEqual({ width: 800, height: 600 })
    })
  })

  describe('flushMetadataCache', () => {
    it('writes the snapshot through a temp file then renames it', async () => {
      setCachedDimensions('/img/a.jpg', 100, 1000, 1920, 1080)

      await flushMetadataCache()

      const cachePath = getMetadataCachePath()
      expect(mockFs.mkdir).toHaveBeenCalledWith(path.dirname(cachePath), { recursive: true })
      expect(mockFs.writeFile).toHaveBeenCalledWith(
        `${cachePath}.tmp`,
        expect.any(String),
      )
      expect(mockFs.rename).toHaveBeenCalledWith(`${cachePath}.tmp`, cachePath)

      const written = JSON.parse(mockFs.writeFile.mock.calls[0][1] as string)
      expect(written['/img/a.jpg']).toEqual([100, 1000, 1920, 1080])
    })

    it('writes nothing when the cache is clean', async () => {
      await flushMetadataCache()

      expect(mockFs.writeFile).not.toHaveBeenCalled()
    })
  })

  describe('initMetadataCache', () => {
    it('loads entries from disk so lookups hit without re-reading headers', async () => {
      mockFs.readFile.mockResolvedValue(JSON.stringify({
        '/img/from-disk.jpg': [100, 1000, 4000, 3000],
      }))

      await initMetadataCache()

      expect(getCachedDimensions('/img/from-disk.jpg', 100, 1000)).toEqual({ width: 4000, height: 3000 })
    })

    it('starts empty when the snapshot is corrupt', async () => {
      mockFs.readFile.mockResolvedValue('not json {{{')

      await initMetadataCache()

      expect(getCachedDimensions('/img/anything.jpg', 100, 1000)).toBeNull()
    })
  })

  describe('eviction', () => {
    it('evicts the oldest entries beyond the cap', () => {
      // Insertion order is age order; overflowing entries drop the oldest.
      for (let i = 0; i < 50001; i++) {
        setCachedDimensions(`/img/${i}.jpg`, 100, 1000, 1920, 1080)
      }

      expect(getCachedDimensions('/img/0.jpg', 100, 1000)).toBeNull()
      expect(getCachedDimensions('/img/50000.jpg', 100, 1000)).toEqual({ width: 1920, height: 1080 })
    })
  })
})
