import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPbimgHandler, createPbthumbHandler, createPbprevHandler, type ProtocolDeps } from '../../electron/protocols.js'
import { TIER_BACKGROUND, TIER_INTERACTIVE, TIER_VISIBLE } from '../../electron/scheduler.js'

function makeDeps(overrides: Partial<ProtocolDeps> = {}): ProtocolDeps {
  return {
    isImageFile: vi.fn((filePath: string) => /\.(jpe?g|png|gif|webp)$/i.test(filePath)),
    fetchOriginalFile: vi.fn(async () => new Response('original-bytes', { status: 200 })),
    // Tests assert tier selection by capturing it; the task just runs.
    scheduleDecode: vi.fn(<T>(_tier: number, run: () => Promise<T>) => run()) as unknown as ProtocolDeps['scheduleDecode'],
    getThumbnailJpeg: vi.fn(async () => Buffer.from('thumb-jpeg')),
    getPreviewJpeg: vi.fn(async () => Buffer.from('preview-jpeg')),
    readValidPreview: vi.fn(async () => Buffer.from('preview-jpeg')),
    readThumbnailByIdentity: vi.fn(async () => null),
    readPreviewByIdentity: vi.fn(async () => null),
    ...overrides,
  }
}

function request(url: string): Request {
  return new Request(url)
}

const IMAGE_URL = `pbimg://local/?path=${encodeURIComponent('/img/a.jpg')}`
const PREV_URL = `pbprev://local/?path=${encodeURIComponent('/img/a.jpg')}&v=123`
const THUMB_URL = `pbthumb://local/?path=${encodeURIComponent('/img/a.jpg')}&v=123`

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

    it('sends no caching contract for unversioned URLs', async () => {
      const response = await createPbimgHandler(deps)(request(IMAGE_URL))
      expect(response.headers.get('cache-control')).toBeNull()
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
    it('serves the jpeg with immutable caching at visible priority', async () => {
      const response = await createPbthumbHandler(deps)(request(THUMB_URL))

      expect(response.status).toBe(200)
      expect(response.headers.get('content-type')).toBe('image/jpeg')
      expect(response.headers.get('cache-control')).toContain('immutable')
      expect(deps.scheduleDecode).toHaveBeenCalledWith(TIER_VISIBLE, expect.any(Function))
    })

    it('rejects non-image paths', async () => {
      const url = `pbthumb://local/?path=${encodeURIComponent('/docs/evil.exe')}&v=1`
      expect((await createPbthumbHandler(deps)(request(url))).status).toBe(404)
    })

    it('returns 404 when generation fails', async () => {
      deps.getThumbnailJpeg = vi.fn(async () => {
        throw new Error('undecodable')
      })
      expect((await createPbthumbHandler(deps)(request(THUMB_URL))).status).toBe(404)
    })

    it('serves identity-keyed cache hits without ever generating', async () => {
      deps.readThumbnailByIdentity = vi.fn(async () => Buffer.from('identity-thumb'))
      const url = `pbthumb://local/?path=${encodeURIComponent('/img/a.jpg')}&v=123&sz=456`

      const response = await createPbthumbHandler(deps)(request(url))

      expect(response.status).toBe(200)
      expect(await response.text()).toBe('identity-thumb')
      expect(response.headers.get('cache-control')).toContain('immutable')
      expect(deps.readThumbnailByIdentity).toHaveBeenCalledWith('/img/a.jpg', 123, 456)
      expect(deps.getThumbnailJpeg).not.toHaveBeenCalled()
    })

    it('falls through to generation when the identity-keyed read misses', async () => {
      deps.readThumbnailByIdentity = vi.fn(async () => null)
      const url = `pbthumb://local/?path=${encodeURIComponent('/img/a.jpg')}&v=123&sz=456`

      const response = await createPbthumbHandler(deps)(request(url))

      expect(response.status).toBe(200)
      expect(await response.text()).toBe('thumb-jpeg')
      expect(deps.getThumbnailJpeg).toHaveBeenCalled()
    })
  })

  describe('pbprev', () => {
    it('serves the preview at interactive priority with immutable caching', async () => {
      const response = await createPbprevHandler(deps)(request(PREV_URL))

      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toContain('immutable')
      expect(deps.scheduleDecode).toHaveBeenCalledWith(TIER_INTERACTIVE, expect.any(Function))
    })

    it('schedules warming traffic at background priority with no-store', async () => {
      const response = await createPbprevHandler(deps)(request(`${PREV_URL}&bg=2`))

      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(deps.scheduleDecode).toHaveBeenCalledWith(TIER_BACKGROUND, expect.any(Function))
    })

    it('waits for generation on a cache miss and serves the fresh preview', async () => {
      deps.readValidPreview = vi.fn(async () => null)

      const response = await createPbprevHandler(deps)(request(PREV_URL))

      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toContain('immutable')
      expect(deps.getPreviewJpeg).toHaveBeenCalledWith('/img/a.jpg')
      expect(deps.fetchOriginalFile).not.toHaveBeenCalled()
    })

    it('answers warming traffic for undecodable images with 204, never original bytes', async () => {
      deps.readValidPreview = vi.fn(async () => null)
      deps.getPreviewJpeg = vi.fn(async () => null)

      const response = await createPbprevHandler(deps)(request(`${PREV_URL}&bg=2`))

      expect(response.status).toBe(204)
      expect(deps.fetchOriginalFile).not.toHaveBeenCalled()
    })

    it('falls back to original bytes for undecodable interactive views', async () => {
      deps.readValidPreview = vi.fn(async () => null)
      deps.getPreviewJpeg = vi.fn(async () => null)

      const response = await createPbprevHandler(deps)(request(PREV_URL))

      expect(response.status).toBe(200)
      expect(await response.text()).toBe('original-bytes')
      expect(deps.fetchOriginalFile).toHaveBeenCalledWith('/img/a.jpg')
    })

    it('returns 404 when neither preview nor original is available', async () => {
      deps.readValidPreview = vi.fn(async () => null)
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

    it('serves identity-keyed cache hits with zero filesystem validation', async () => {
      deps.readPreviewByIdentity = vi.fn(async () => Buffer.from('identity-preview'))
      const url = `pbprev://local/?path=${encodeURIComponent('/img/a.jpg')}&v=123&sz=456`

      const response = await createPbprevHandler(deps)(request(url))

      expect(response.status).toBe(200)
      expect(await response.text()).toBe('identity-preview')
      expect(response.headers.get('cache-control')).toContain('immutable')
      expect(deps.readPreviewByIdentity).toHaveBeenCalledWith('/img/a.jpg', 123, 456)
      // Zero-roundtrip means exactly that: no stat-based validation at all.
      expect(deps.readValidPreview).not.toHaveBeenCalled()
      expect(deps.getPreviewJpeg).not.toHaveBeenCalled()
    })

    it('identity-keyed hits still honor warming no-store semantics', async () => {
      deps.readPreviewByIdentity = vi.fn(async () => Buffer.from('identity-preview'))
      const url = `pbprev://local/?path=${encodeURIComponent('/img/a.jpg')}&v=123&sz=456&bg=2`

      const response = await createPbprevHandler(deps)(request(url))

      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(deps.scheduleDecode).toHaveBeenCalledWith(TIER_BACKGROUND, expect.any(Function))
    })

    it('goes straight to generation when the identity-keyed read misses', async () => {
      deps.readPreviewByIdentity = vi.fn(async () => null)
      const url = `pbprev://local/?path=${encodeURIComponent('/img/a.jpg')}&v=123&sz=456`

      const response = await createPbprevHandler(deps)(request(url))

      expect(response.status).toBe(200)
      expect(deps.getPreviewJpeg).toHaveBeenCalled()
      // The stat-based read is redundant here — generation stats internally.
      expect(deps.readValidPreview).not.toHaveBeenCalled()
    })

    it('uses the stat-based fast path for unversioned legacy URLs', async () => {
      const url = `pbprev://local/?path=${encodeURIComponent('/img/a.jpg')}`

      const response = await createPbprevHandler(deps)(request(url))

      expect(response.status).toBe(200)
      expect(deps.readValidPreview).toHaveBeenCalled()
      expect(deps.readPreviewByIdentity).not.toHaveBeenCalled()
    })
  })
})
