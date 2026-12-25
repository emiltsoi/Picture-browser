import { useEffect, useRef } from 'react'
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
  const lastSignatureRef = useRef('')
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    const api = window.pictureBrowserAPI
    if (!api || selectedIndex === null || images.length < 2) {
      lastSignatureRef.current = ''
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      return
    }

    const candidates = previewWarmOrder(images, selectedIndex).filter(
      (image) => !(image.modifiedTime === 0 && image.size === 0),
    )
    if (candidates.length === 0) {
      lastSignatureRef.current = ''
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      return
    }

    const signature = candidates
      .map((image) => `${image.path}\0${image.modifiedTime}\0${image.size}`)
      .join('\n')
    if (signature === lastSignatureRef.current) {
      return
    }
    lastSignatureRef.current = signature

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
    }

    // Debounced: rapid navigation must not restart the walk (nor ship a
    // large list over IPC) on every keystroke — warming follows the
    // position the user settles on, which is also the ordering that matters.
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      const items = candidates.map((image) => ({
        path: image.path,
        mtime: image.modifiedTime,
        size: image.size,
      }))
      void api.warmPreviews(items)
    }, 300)
  }, [images, selectedIndex])
}
