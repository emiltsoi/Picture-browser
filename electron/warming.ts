import { TIER_BACKGROUND } from './scheduler.js'

// Main-process preview warming. The renderer sends the distance-ordered
// candidate list once per position change; this module then walks it serially,
// generating whatever is not yet cached at background scheduler priority.
//
// Why this lives in the main process rather than as renderer fetch traffic
// (the previous design): the renderer's requests were paced by
// requestIdleCallback, which Chromium only fires while frames are produced —
// in a static viewer that meant one generation per several seconds instead of
// one per ~130ms of decode work. Warming was an order of magnitude slower than
// the hardware allowed, and every response also shipped ~800KB of cache bytes
// into the renderer only to be discarded. Neither cost exists here: the loop
// is generation-bound and touches nothing but the cache and the originals.
//
// Cancellation is generational: each new warm() call supersedes the previous
// walk. Stale walks stop mattering because the expensive per-item step checks
// the generation counter first — directory changes never waste network I/O
// generating previews for folders the user has already left.

export interface WarmItem {
  path: string
  mtime: number
  size: number
}

export interface WarmerDeps {
  // Cheap existence check keyed by scan-observed identity — no original-file
  // access, no payload read.
  hasPreviewByIdentity: (filePath: string, mtime: number, size: number) => Promise<boolean>
  scheduleDecode: <T>(tier: number, run: () => Promise<T>) => Promise<T>
  getPreviewJpeg: (filePath: string) => Promise<Buffer | null>
}

export interface PreviewWarmer {
  warm: (items: WarmItem[]) => void
}

export function createPreviewWarmer(deps: WarmerDeps): PreviewWarmer {
  let generation = 0

  async function walk(items: WarmItem[], myGeneration: number): Promise<void> {
    for (const item of items) {
      if (myGeneration !== generation) {
        return
      }
      try {
        // Identity-keyed existence check: already-warm files cost a single
        // local cache stat, so even a full re-walk of the album after every
        // navigation is near-free and no dedup bookkeeping is needed.
        if (await deps.hasPreviewByIdentity(item.path, item.mtime, item.size)) {
          continue
        }
      } catch {
        // Existence check itself failed — treat as missing and try to generate.
      }
      if (myGeneration !== generation) {
        return
      }
      try {
        await deps.scheduleDecode(TIER_BACKGROUND, () => deps.getPreviewJpeg(item.path))
      } catch {
        // Undecodable or unreadable files are simply skipped — warming is
        // speculative and must never surface errors.
      }
    }
  }

  return {
    warm(items: WarmItem[]): void {
      generation++
      const myGeneration = generation
      // Fire and forget: the walk is independent of the IPC caller's lifetime.
      void walk(items, myGeneration)
    },
  }
}
