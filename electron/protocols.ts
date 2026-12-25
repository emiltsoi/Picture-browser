import { TIER_INTERACTIVE, TIER_VISIBLE } from './scheduler.js'

// Custom image protocol handlers, extracted from main.ts as dependency-
// injected factories so the correctness-critical logic (tier selection,
// cache headers, fallbacks, path validation) is unit-testable. Wiring with
// the real implementations happens in main.ts.

export interface ProtocolDeps {
  isImageFile: (filePath: string) => boolean
  // Streams the original file bytes (net.fetch of a file:// URL in production).
  fetchOriginalFile: (filePath: string) => Promise<Response>
  scheduleDecode: <T>(tier: number, run: () => Promise<T>) => Promise<T>
  getThumbnailJpeg: (filePath: string) => Promise<Buffer>
  getPreviewJpeg: (filePath: string) => Promise<Buffer | null>
  // Zero-roundtrip fast paths: cache reads keyed by the scan-observed content
  // identity carried in the request URL — no filesystem access to the original
  // at all. On network drives a stat is a full RTT, so these skip the latency
  // tax on every image served. Null when nothing is cached for that identity
  // (including the file having changed since the scan — the caller then falls
  // through to the stat-based path, which regenerates and self-corrects).
  readThumbnailByIdentity: (filePath: string, mtime: number, size: number) => Promise<Buffer | null>
  readPreviewByIdentity: (filePath: string, mtime: number, size: number) => Promise<Buffer | null>
}

const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable'

function jpegResponse(buf: Buffer, cacheControl: string): Response {
  const view = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
  return new Response(view, {
    headers: { 'content-type': 'image/jpeg', 'cache-control': cacheControl },
  })
}

function notFound(): Response {
  return new Response('Not found', { status: 404 })
}

// Full-size image: pbimg://local/?path=<encoded absolute path>
// This is a deliberate pass-through proxy of file:// — not redundant: in
// dev the renderer runs on http://localhost, which may not embed file://
// subresources, and custom schemes give uniform caching/referrer behavior
// across dev and production. pbthumb/pbprev build on the same foundation.
export function createPbimgHandler(deps: ProtocolDeps) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url)
    const filePath = url.searchParams.get('path') ?? ''
    if (!filePath || !deps.isImageFile(filePath)) {
      return notFound()
    }

    try {
      const upstream = await deps.fetchOriginalFile(filePath)
      // Only real content-addressed identities (positive v and sz) are
      // immutable; sentinel (v=0&sz=0) or unversioned callers get no contract.
      const hasIdentity = Number(url.searchParams.get('v')) > 0 && Number(url.searchParams.get('sz')) > 0
      if (hasIdentity) {
        const headers = new Headers(upstream.headers)
        headers.set('cache-control', IMMUTABLE_CACHE)
        return new Response(upstream.body, { status: upstream.status, headers })
      }
      return upstream
    } catch {
      return notFound()
    }
  }
}

// Thumbnail: pbthumb://local/?path=<encoded>&v=<mtime>&sz=<size>. Canonical-sized
// in the cache; the renderer scales with CSS.
export function createPbthumbHandler(deps: ProtocolDeps) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url)
    const filePath = url.searchParams.get('path') ?? ''
    if (!filePath || !deps.isImageFile(filePath)) {
      return notFound()
    }

    // Zero-roundtrip fast path: the scan-observed identity rides in the URL,
    // so a cache hit needs no filesystem access to the original and never
    // blocks behind CPU decode lanes.
    const mtime = Number(url.searchParams.get('v'))
    const size = Number(url.searchParams.get('sz'))
    const hasIdentity = mtime > 0 && size > 0
    const cacheControl = hasIdentity ? IMMUTABLE_CACHE : 'no-store'
    if (hasIdentity) {
      const hit = await deps.readThumbnailByIdentity(filePath, mtime, size)
      if (hit) {
        return jpegResponse(hit, cacheControl)
      }
    }

    try {
      const jpeg = await deps.scheduleDecode(TIER_VISIBLE, () => deps.getThumbnailJpeg(filePath))
      return jpegResponse(jpeg, cacheControl)
    } catch {
      return notFound()
    }
  }
}

// Screen-size preview: pbprev://local/?path=<encoded>&v=<mtime>&sz=<size>.
//
// Cache hit: the preview bytes, served directly from disk without entering
// the decode scheduler. Only real identity URLs (positive v and sz) are
// immutable-cacheable; unversioned / Phase A sentinel URLs get no-store so
// they never poison Chromium's HTTP cache.
//
// Cache miss: the request waits on generation (deduplicated across
// concurrent requesters) and falls back to original bytes only when the
// image is undecodable, so the renderer always gets something displayable.
//
// Neighbor prefetch deliberately uses the unmarked interactive URL — it is
// byte-identical to the display URL so a completed prefetch is a memory
// cache hit at arrival.
export function createPbprevHandler(deps: ProtocolDeps) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url)
    const filePath = url.searchParams.get('path') ?? ''
    if (!filePath || !deps.isImageFile(filePath)) {
      return notFound()
    }

    // Zero-roundtrip fast path: the scan-observed identity rides in the URL,
    // so a cache hit needs no filesystem access to the original and never
    // blocks behind CPU decode lanes. A miss falls through to generation,
    // which stats the file anyway and self-corrects for changed content.
    const mtime = Number(url.searchParams.get('v'))
    const size = Number(url.searchParams.get('sz'))
    const hasIdentity = mtime > 0 && size > 0
    const cacheControl = hasIdentity ? IMMUTABLE_CACHE : 'no-store'
    if (hasIdentity) {
      const hit = await deps.readPreviewByIdentity(filePath, mtime, size)
      if (hit) {
        return jpegResponse(hit, cacheControl)
      }
    }

    // Miss: wait for generation (deduplicated across concurrent requesters).
    // Serving original bytes instead was measured to be neutral-to-harmful:
    // cold-start latency is CPU-contention-bound, and rendering the original
    // doubles the decode work per image.
    const jpeg = await deps.scheduleDecode(TIER_INTERACTIVE, () => deps.getPreviewJpeg(filePath))
    if (jpeg) {
      return jpegResponse(jpeg, cacheControl)
    }

    // Generation failed (undecodable format): fall back to original bytes so
    // the user always gets something displayable.
    try {
      return await deps.fetchOriginalFile(filePath)
    } catch {
      return notFound()
    }
  }
}
