import { TIER_BACKGROUND, TIER_INTERACTIVE, TIER_VISIBLE } from './scheduler.js'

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
  // Cheap fast path: the cached preview bytes if valid for current file
  // content, null otherwise (no decoding).
  readValidPreview: (filePath: string) => Promise<Buffer | null>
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

function pathFromRequest(request: Request): string {
  return new URL(request.url).searchParams.get('path') ?? ''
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
    const filePath = pathFromRequest(request)
    if (!filePath || !deps.isImageFile(filePath)) {
      return notFound()
    }

    try {
      const upstream = await deps.fetchOriginalFile(filePath)
      // Versioned URLs (v/sz in the query) are content-addressed, so the
      // bytes behind them never change — mark them immutable like the
      // thumbnail/preview tiers. Unversioned callers get no caching contract.
      const url = new URL(request.url)
      if (url.searchParams.has('v') && url.searchParams.has('sz')) {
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
    // so a cache hit needs no filesystem access to the original — a full RTT
    // saved per thumbnail on network drives.
    const mtime = Number(url.searchParams.get('v'))
    const size = Number(url.searchParams.get('sz'))
    if (mtime > 0 && size > 0) {
      const hit = await deps.scheduleDecode(TIER_VISIBLE, () => deps.readThumbnailByIdentity(filePath, mtime, size))
      if (hit) {
        return new Response(new Uint8Array(hit), {
          headers: { 'content-type': 'image/jpeg', 'cache-control': IMMUTABLE_CACHE },
        })
      }
    }

    try {
      const jpeg = await deps.scheduleDecode(TIER_VISIBLE, () => deps.getThumbnailJpeg(filePath))
      // Versioned URLs (the v param carries mtime) make immutable caching
      // safe: overwritten content means a new URL, never a stale hit.
      return new Response(new Uint8Array(jpeg), {
        headers: { 'content-type': 'image/jpeg', 'cache-control': IMMUTABLE_CACHE },
      })
    } catch {
      return notFound()
    }
  }
}

// Screen-size preview: pbprev://local/?path=<encoded>&v=<mtime>.
//
// Cache hit: the preview bytes, immutable-cacheable (the URL's mtime version
// param means overwritten content is always a new URL). Warming traffic
// (bg=2) gets no-store responses: it exists only to trigger generation, and
// caching ~800KB per file in Chromium's HTTP cache as well would double
// storage and churn out the useful entries.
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

    const isWarm = url.searchParams.get('bg') === '2'
    const tier = isWarm ? TIER_BACKGROUND : TIER_INTERACTIVE

    // Zero-roundtrip fast path: the scan-observed identity rides in the URL,
    // so a cache hit needs no filesystem access to the original — a full RTT
    // saved per image on network drives, for display, prefetch, and warming
    // traffic alike. A miss falls through to generation, which stats the file
    // anyway and thereby self-corrects for content changed since the scan.
    const mtime = Number(url.searchParams.get('v'))
    const size = Number(url.searchParams.get('sz'))
    if (mtime > 0 && size > 0) {
      const hit = await deps.scheduleDecode(tier, () => deps.readPreviewByIdentity(filePath, mtime, size))
      if (hit) {
        return new Response(new Uint8Array(hit), {
          headers: { 'content-type': 'image/jpeg', 'cache-control': isWarm ? 'no-store' : IMMUTABLE_CACHE },
        })
      }
    } else {
      // Legacy unversioned URLs: validate against live file state instead.
      const cached = await deps.scheduleDecode(tier, () => deps.readValidPreview(filePath))
      if (cached) {
        return new Response(new Uint8Array(cached), {
          headers: { 'content-type': 'image/jpeg', 'cache-control': isWarm ? 'no-store' : IMMUTABLE_CACHE },
        })
      }
    }

    // Miss: wait for generation (deduplicated across concurrent requesters).
    // Serving original bytes instead was measured to be neutral-to-harmful:
    // cold-start latency is CPU-contention-bound, and rendering the original
    // doubles the decode work per image.
    const jpeg = await deps.scheduleDecode(tier, () => deps.getPreviewJpeg(filePath))
    if (jpeg) {
      return new Response(new Uint8Array(jpeg), {
        headers: { 'content-type': 'image/jpeg', 'cache-control': isWarm ? 'no-store' : IMMUTABLE_CACHE },
      })
    }

    // Generation failed (undecodable format). Warming traffic wanted only the
    // generation — a bare 204 avoids shipping megabytes of originals to a
    // fire-and-forget fetch; interactive traffic falls back to the original
    // so the user always gets something displayable.
    if (isWarm) {
      return new Response(null, { status: 204 })
    }
    try {
      return await deps.fetchOriginalFile(filePath)
    } catch {
      return notFound()
    }
  }
}
