import { app } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { writeFileAtomic } from './fs-utils.js'
import { normaliseCachePath } from './utils.js'

// Persistent cache of image dimensions keyed by absolute file path.
// Dimensions are invariant for an unchanged file, so a validated hit means the
// header never needs re-reading. Validation uses the (size, mtimeMs) tuple we
// already stat during scans — a mismatch means the file changed and the entry
// is treated as absent.
export interface MetadataEntry {
  size: number
  mtimeMs: number
  width: number | null
  height: number | null
}

// On-disk format: { [filePath]: [size, mtimeMs, width, height] } — tuple arrays
// keep the snapshot small (tens of thousands of entries stay a few MB).
type SerializedCache = Record<string, [number, number, number | null, number | null]>

const MAX_ENTRIES = 50000
const FLUSH_DEBOUNCE_MS = 2000

const entries = new Map<string, MetadataEntry>()
let loadPromise: Promise<void> | null = null
let flushTimer: ReturnType<typeof setTimeout> | null = null
let dirty = false

export function getMetadataCachePath(): string {
  return path.join(app.getPath('userData'), 'metadata-cache-v2.json')
}

async function loadFromDisk(): Promise<void> {
  try {
    const raw = await fs.readFile(getMetadataCachePath(), 'utf-8')
    const serialized = JSON.parse(raw) as SerializedCache
    for (const filePath in serialized) {
      if (!Object.prototype.hasOwnProperty.call(serialized, filePath)) {
        continue
      }
      const [size, mtimeMs, width, height] = serialized[filePath]
      // Non-destructive merge: entries written by the current session during
      // the load window are scan-fresh and always win over disk data.
      const key = normaliseCachePath(filePath)
      if (!entries.has(key)) {
        entries.set(key, { size, mtimeMs, width, height })
      }
    }
  } catch {
    // Missing or corrupt cache — start empty, it rebuilds itself.
  }
}

// Lazy singleton load: callers never wait for disk more than once, and the
// cache works even if initMetadataCache() was never called (e.g. tests).
function ensureLoaded(): Promise<void> {
  if (!loadPromise) {
    loadPromise = loadFromDisk()
  }
  return loadPromise
}

export function initMetadataCache(): Promise<void> {
  return ensureLoaded()
}

// Validated lookup: returns dimensions only when the cached size+mtime match
// the file as it exists now. Null means "no usable entry" (absent or stale).
export function getCachedDimensions(
  filePath: string,
  size: number,
  mtimeMs: number,
): { width: number | null; height: number | null } | null {
  const key = normaliseCachePath(filePath)
  const entry = entries.get(key)
  if (!entry || entry.size !== size || entry.mtimeMs !== mtimeMs) {
    return null
  }
  // Promote on hit so LRU eviction keeps hot albums.
  entries.delete(key)
  entries.set(key, entry)
  return { width: entry.width, height: entry.height }
}

export function setCachedDimensions(
  filePath: string,
  size: number,
  mtimeMs: number,
  width: number | null,
  height: number | null,
): void {
  const key = normaliseCachePath(filePath)
  if (entries.has(key)) {
    entries.delete(key)
  }
  entries.set(key, { size, mtimeMs, width, height })

  // Map insertion order doubles as age order — evict the oldest entries.
  while (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next().value
    if (oldest === undefined) {
      break
    }
    entries.delete(oldest)
  }

  dirty = true
  scheduleFlush()
}

function scheduleFlush(): void {
  if (flushTimer) {
    clearTimeout(flushTimer)
  }
  flushTimer = setTimeout(() => {
    flushTimer = null
    void flushMetadataCache()
  }, FLUSH_DEBOUNCE_MS)
  // A pending cache flush must never keep the app alive on quit.
  flushTimer.unref?.()
}

// True while in-memory entries exist that no successful flush has persisted —
// what the quit handler needs to decide whether intercepting quit is needed.
export function hasPendingMetadataFlush(): boolean {
  return dirty
}

export async function flushMetadataCache(): Promise<void> {
  if (!dirty) {
    return
  }
  dirty = false
  try {
    const serialized: SerializedCache = {}
    for (const [filePath, entry] of entries) {
      serialized[filePath] = [entry.size, entry.mtimeMs, entry.width, entry.height]
    }
    const cachePath = getMetadataCachePath()
    await fs.mkdir(path.dirname(cachePath), { recursive: true })
    // Write-then-rename so a crash mid-write can't corrupt the snapshot.
    // Unique temp names because the debounced flush and the quit-time flush
    // can overlap.
    await writeFileAtomic(cachePath, JSON.stringify(serialized))
  } catch (error) {
    // Restore the dirty flag or the data is never flushed again: entries that
    // failed to persist would silently vanish at quit. The next set() or the
    // quit-time flush retries.
    dirty = true
    console.error('Failed to flush metadata cache:', error)
  }
}

// Test support: reset all module state.
export function resetMetadataCacheForTests(): void {
  entries.clear()
  loadPromise = null
  dirty = false
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
}
