import { useEffect, useRef } from 'react'
import type { ImageItem } from '../types'
import { getPreviewUrl } from '../utils/urls'
import { previewWarmOrder } from '../utils/warm-order'

/**
 * Generates screen-size previews in the background while the user browses, so
 * a cold album becomes a warm album within minutes of idle time. Requests are
 * serialized (one at a time), fired only when the browser is idle, ordered by
 * distance from the current position, and marked bg=2 so the main-process
 * scheduler never lets them delay anything the user is actually waiting for.
 *
 * fetch() rather than Image() is deliberate: the response bytes are irrelevant
 * (generation happens in the main process cache), and fetching avoids pinning
 * decoded bitmaps in the renderer's memory cache.
 */
export function usePreviewWarmer(images: ImageItem[], selectedIndex: number | null): void {
  // Paths already requested persist across re-runs so a position change never
  // re-triggers generation work.
  const requestedRef = useRef(new Set<string>())

  useEffect(() => {
    if (selectedIndex === null || images.length < 2) {
      return
    }

    let cancelled = false
    let idleHandle: number | null = null
    let inFlight = false

    const order = previewWarmOrder(images, selectedIndex)
    let cursor = 0

    const pump = () => {
      if (cancelled || inFlight) {
        return
      }
      while (cursor < order.length) {
        const image = order[cursor]
        cursor++
        if (requestedRef.current.has(image.path)) {
          continue
        }
        requestedRef.current.add(image.path)
        inFlight = true
        fetch(`${getPreviewUrl(image.path, image.modifiedTime, image.size)}&bg=2`, { mode: 'no-cors' })
          .catch(() => {})
          .finally(() => {
            inFlight = false
            if (!cancelled) {
              schedule()
            }
          })
        return
      }
    }

    const schedule = () => {
      if (cancelled) {
        return
      }
      if (typeof requestIdleCallback === 'function') {
        idleHandle = requestIdleCallback(pump, { timeout: 3000 })
      } else {
        idleHandle = window.setTimeout(pump, 500)
      }
    }

    schedule()

    return () => {
      cancelled = true
      if (idleHandle !== null) {
        if (typeof cancelIdleCallback === 'function') {
          cancelIdleCallback(idleHandle)
        } else {
          clearTimeout(idleHandle)
        }
      }
    }
  }, [images, selectedIndex])
}
