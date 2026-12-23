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
      return await deps.fetchOriginalFile(filePath)
    } catch {
      return notFound()
    }
  }
}

// Thumbnail: pbthumb://local/?path=<encoded>&v=<mtime>. Canonical-sized in
// the cache; the renderer scales with CSS.
export function createPbthumbHandler(deps: ProtocolDeps) {
  return async (request: Request): Promise<Response> => {
    const filePath = pathFromRequest(request)
    if (!filePath || !deps.isImageFile(filePath)) {
      return notFound()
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

// Screen-size preview: pbprev://local/?path=<encoded>&v=<mtime>. Falls back
// to the original bytes when no preview can be produced (undecodable
// formats), so the renderer always gets something displayable.
//
// bg=2 marks idle-time warming: speculative work that yields to everything.
// Neighbor prefetch deliberately uses the unmarked interactive URL — it is
// byte-identical to the display URL so a completed prefetch is a memory
// cache hit at arrival, and FIFO ordering already protects the image the
// user is waiting on (requested before any prefetch).
export function createPbprevHandler(deps: ProtocolDeps) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url)
    const filePath = url.searchParams.get('path') ?? ''
    if (!filePath || !deps.isImageFile(filePath)) {
      return notFound()
    }

    const isWarm = url.searchParams.get('bg') === '2'
    const jpeg = await deps.scheduleDecode(isWarm ? TIER_BACKGROUND : TIER_INTERACTIVE, () =>
      deps.getPreviewJpeg(filePath),
    )
    if (jpeg) {
      // immutable is safe because the URL carries the file's mtime as a
      // version param. Warming responses are no-store: their only purpose is
      // triggering the server-side generation, and caching ~800KB per file
      // in Chromium's HTTP cache as well would double storage and churn out
      // the useful entries.
      return new Response(new Uint8Array(jpeg), {
        headers: { 'content-type': 'image/jpeg', 'cache-control': isWarm ? 'no-store' : IMMUTABLE_CACHE },
      })
    }

    try {
      return await deps.fetchOriginalFile(filePath)
    } catch {
      return notFound()
    }
  }
}
