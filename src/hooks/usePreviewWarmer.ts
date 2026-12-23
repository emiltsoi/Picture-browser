import { useEffect } from 'react'
import type { ImageItem } from '../types'
import { previewWarmOrder } from '../utils/warm-order'

/**
 * Asks the main process to generate screen-size previews in the background,
 * so a cold album becomes a warm album while the user browses. Candidates are
 * ordered by distance from the current position; the heavy lifting (existence
 * checks, generation, prioritization) all lives in the main process — see
 * electron/warming.ts for why. Each position change sends a fresh list, which
 * atomically supersedes the previous walk there, so warming always follows
 * the user and no cancellation bookkeeping is needed here.
 */
export function usePreviewWarmer(images: ImageItem[], selectedIndex: number | null): void {
  useEffect(() => {
    const api = window.pictureBrowserAPI
    if (!api || selectedIndex === null || images.length < 2) {
      return
    }

    // Debounced: rapid navigation must not restart the walk (nor ship a
    // thousand-entry list over IPC) on every keystroke — warming follows the
    // position the user settles on, which is also the ordering that matters.
    const timer = window.setTimeout(() => {
      const items = previewWarmOrder(images, selectedIndex).map((image) => ({
        path: image.path,
        mtime: image.modifiedTime,
        size: image.size,
      }))
      void api.warmPreviews(items)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [images, selectedIndex])
}
