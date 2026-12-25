import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPbimgHandler, createPbthumbHandler, createPbprevHandler, type ProtocolDeps } from '../../electron/protocols.js'
import { TIER_INTERACTIVE, TIER_VISIBLE } from '../../electron/scheduler.js'

function makeDeps(overrides: Partial<ProtocolDeps> = {}): ProtocolDeps {
  return {
    isImageFile: vi.fn((filePath: string) => /\.(jpe?g|png|gif|webp)$/i.test(filePath)),
    fetchOriginalFile: vi.fn(async () => new Response('original-bytes', { status: 200 })),
    // Tests assert tier selection by capturing it; the task just runs.
    scheduleDecode: vi.fn(<T>(_tier: number, run: () => Promise<T>) => run()) as unknown as ProtocolDeps['scheduleDecode'],
    getThumbnailJpeg: vi.fn(async () => Buffer.from('thumb-jpeg')),
    getPreviewJpeg: vi.fn(async () => Buffer.from('preview-jpeg')),
    readThumbnailByIdentity: vi.fn(async () => null),
    readPreviewByIdentity: vi.fn(async () => null),
    ...overrides,
  }
}

function request(url: string): Request {
  return new Request(url)
}

const IMAGE_URL = `pbimg://local/?path=${encodeURIComponent('/img/a.jpg')}`
const PREV_URL = `pbprev://local/?path=${encodeURIComponent('/img/a.jpg')}&v=123&sz=456`
const PREV_SENTINEL_URL = `pbprev://local/?path=${encodeURIComponent('/img/a.jpg')}&v=0&sz=0`
const THUMB_URL = `pbthumb://local/?path=${encodeURIComponent('/img/a.jpg')}&v=123&sz=456`
const THUMB_SENTINEL_URL = `pbthumb://local/?path=${encodeURIComponent('/img/a.jpg')}&v=0&sz=0`

describe('protocol handlers', () => {
  let deps: ProtocolDeps

  beforeEach(() => {
    deps = makeDeps()
  })

  describe('pbimg', () => {
    it('streams original bytes for a valid image path', async () => {
      const response = await createPbimgHandler(deps)(request(IMAGE_URL))
      expect(response.status).toBe(200)
      expect(await response.text()).toBe('original-bytes')
    })

    it('marks identity-versioned original URLs immutable', async () => {
      const versioned = `${IMAGE_URL}&v=123&sz=456`
      const response = await createPbimgHandler(deps)(request(versioned))
      expect(response.headers.get('cache-control')).toContain('immutable')
      expect(await response.text()).toBe('original-bytes')
    })

    it('sends no caching contract for unversioned or sentinel URLs', async () => {
      expect((await createPbimgHandler(deps)(request(IMAGE_URL))).headers.get('cache-control')).toBeNull()
      expect((await createPbimgHandler(deps)(request(`${IMAGE_URL}&v=0&sz=0`))).headers.get('cache-control')).toBeNull()
    })

    it('rejects non-image extensions and missing paths', async () => {
      const handler = createPbimgHandler(deps)
      expect((await handler(request(`pbimg://local/?path=${encodeURIComponent('/docs/evil.exe')}`))).status).toBe(404)
      expect((await handler(request('pbimg://local/'))).status).toBe(404)
    })

    it('returns 404 when the file cannot be read', async () => {
      deps.fetchOriginalFile = vi.fn(async () => {
        throw new Error('ENOENT')
      })
      expect((await createPbimgHandler(deps)(request(IMAGE_URL))).status).toBe(404)
    })
  })

  describe('pbthumb', () => {
    it('serves the jpeg with immutable caching at visible priority on miss', async () => {
      const response = await createPbthumbHandler(deps)(request(THUMB_URL))

      expect(response.status).toBe(200)
      expect(response.headers.get('content-type')).toBe('image/jpeg')
      expect(response.headers.get('cache-control')).toContain('immutable')
      expect(deps.scheduleDecode).toHaveBeenCalledWith(TIER_VISIBLE, expect.any(Function))
    })

    it('uses no-store and skips identity lookup for sentinel URLs', async () => {
      const response = await createPbthumbHandler(deps)(request(THUMB_SENTINEL_URL))

      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(deps.readThumbnailByIdentity).not.toHaveBeenCalled()
      expect(deps.scheduleDecode).toHaveBeenCalledWith(TIER_VISIBLE, expect.any(Function))
    })

    it('rejects non-image paths', async () => {
      const url = `pbthumb://local/?path=${encodeURIComponent('/docs/evil.exe')}&v=1&sz=2`
      expect((await createPbthumbHandler(deps)(request(url))).status).toBe(404)
    })

    it('returns 404 when generation fails', async () => {
      deps.getThumbnailJpeg = vi.fn(async () => {
        throw new Error('undecodable')
      })
      expect((await createPbthumbHandler(deps)(request(THUMB_URL))).status).toBe(404)
    })

    it('serves identity-keyed cache hits directly without entering the scheduler or generating', async () => {
      deps.readThumbnailByIdentity = vi.fn(async () => Buffer.from('xx-identity-thumb-yy').subarray(3, 17))

      const response = await createPbthumbHandler(deps)(request(THUMB_URL))

      expect(response.status).toBe(200)
      expect(await response.text()).toBe('identity-thumb')
      expect(response.headers.get('cache-control')).toContain('immutable')
      expect(deps.readThumbnailByIdentity).toHaveBeenCalledWith('/img/a.jpg', 123, 456)
      expect(deps.scheduleDecode).not.toHaveBeenCalled()
      expect(deps.getThumbnailJpeg).not.toHaveBeenCalled()
    })

    it('falls through to generation when the identity-keyed read misses', async () => {
      deps.readThumbnailByIdentity = vi.fn(async () => null)

      const response = await createPbthumbHandler(deps)(request(THUMB_URL))

      expect(response.status).toBe(200)
      expect(await response.text()).toBe('thumb-jpeg')
      expect(deps.scheduleDecode).toHaveBeenCalledWith(TIER_VISIBLE, expect.any(Function))
      expect(deps.getThumbnailJpeg).toHaveBeenCalled()
    })
  })

  describe('pbprev', () => {
    it('serves the preview at interactive priority with immutable caching on miss', async () => {
      const response = await createPbprevHandler(deps)(request(PREV_URL))

      expect(response.status).toBe(200)
      expect(await response.text()).toBe('preview-jpeg')
      expect(response.headers.get('cache-control')).toContain('immutable')
      expect(deps.scheduleDecode).toHaveBeenCalledWith(TIER_INTERACTIVE, expect.any(Function))
      expect(deps.fetchOriginalFile).not.toHaveBeenCalled()
    })

    it('uses no-store and skips identity lookup for sentinel or unversioned URLs', async () => {
      const sentinel = await createPbprevHandler(deps)(request(PREV_SENTINEL_URL))
      expect(sentinel.status).toBe(200)
      expect(sentinel.headers.get('cache-control')).toBe('no-store')
      expect(deps.readPreviewByIdentity).not.toHaveBeenCalled()

      const unversioned = await createPbprevHandler(deps)(request(`pbprev://local/?path=${encodeURIComponent('/img/a.jpg')}`))
      expect(unversioned.status).toBe(200)
      expect(unversioned.headers.get('cache-control')).toBe('no-store')
      expect(deps.readPreviewByIdentity).not.toHaveBeenCalled()
    })

    it('falls back to original bytes for undecodable interactive views', async () => {
      deps.getPreviewJpeg = vi.fn(async () => null)

      const response = await createPbprevHandler(deps)(request(PREV_URL))

      expect(response.status).toBe(200)
      expect(await response.text()).toBe('original-bytes')
      expect(deps.fetchOriginalFile).toHaveBeenCalledWith('/img/a.jpg')
    })

    it('returns 404 when neither preview nor original is available', async () => {
      deps.getPreviewJpeg = vi.fn(async () => null)
      deps.fetchOriginalFile = vi.fn(async () => {
        throw new Error('ENOENT')
      })

      expect((await createPbprevHandler(deps)(request(PREV_URL))).status).toBe(404)
    })

    it('rejects non-image paths before touching the scheduler', async () => {
      const url = `pbprev://local/?path=${encodeURIComponent('/docs/evil.exe')}`
      expect((await createPbprevHandler(deps)(request(url))).status).toBe(404)
      expect(deps.scheduleDecode).not.toHaveBeenCalled()
    })

    it('serves identity-keyed cache hits directly without entering the scheduler or generating', async () => {
      deps.readPreviewByIdentity = vi.fn(async () => Buffer.from('aa-identity-preview-bb').subarray(3, 19))

      const response = await createPbprevHandler(deps)(request(PREV_URL))

      expect(response.status).toBe(200)
      expect(await response.text()).toBe('identity-preview')
      expect(response.headers.get('cache-control')).toContain('immutable')
      expect(deps.readPreviewByIdentity).toHaveBeenCalledWith('/img/a.jpg', 123, 456)
      expect(deps.scheduleDecode).not.toHaveBeenCalled()
      expect(deps.getPreviewJpeg).not.toHaveBeenCalled()
    })

    it('goes straight to generation when the identity-keyed read misses', async () => {
      deps.readPreviewByIdentity = vi.fn(async () => null)

      const response = await createPbprevHandler(deps)(request(PREV_URL))

      expect(response.status).toBe(200)
      expect(deps.getPreviewJpeg).toHaveBeenCalledWith('/img/a.jpg')
      expect(deps.scheduleDecode).toHaveBeenCalledWith(TIER_INTERACTIVE, expect.any(Function))
    })
  })
})
