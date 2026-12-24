import { useEffect, useRef } from 'react'
import type { FitMode, ImageItem } from '../types'
import { getDisplayUrl } from '../utils/display'

const PRELOAD_RANGE = 2

// The prefetch MUST request the byte-identical URL the viewer will display:
// Chromium's memory cache keys on the full URL, so prefetching the preview
// while the viewer displays the original (small images, actual-size mode,
// deep zoom) is a guaranteed cache miss — the original streams cold at
// navigation time, exactly what prefetching exists to prevent. The decision
// therefore mirrors the viewer's own display decision. The stage size is
// approximated by the live window size — the viewer's measured stage isn't
// available at this level; borderline fit-width/height cases may still
// mismatch slightly, but the dominant cases (small images, actual mode,
// custom zoom, fit-screen) are exact.
export function getPreloadUrl(image: ImageItem, fitMode: FitMode, customZoomPercent: number): string {
  const stageGuess =
    typeof window !== 'undefined' ? { width: window.innerWidth, height: window.innerHeight } : undefined
  return getDisplayUrl(image, fitMode, customZoomPercent, stageGuess)
}

// Preloads ±PRELOAD_RANGE neighbors within the filtered list so navigation
// hits Chromium's memory cache instead of reading and decoding at keypress
// time. Lives outside useImageLoader because it needs the fit/zoom state
// owned by useViewerTransform, which in turn consumes the loader's outputs —
// a single hook would be circular.
export function useNeighborPrefetch(
  filteredImages: ImageItem[],
  displaySelectedIndex: number,
  fitMode: FitMode,
  customZoomPercent: number,
): void {
  // Keyed on URL, not path: when the display decision flips an image between
  // preview and original (fit-mode change, zoom crossing the preview
  // resolution), the already-prefetched URL must not block prefetching the
  // newly correct one.
  const preloadedUrlsRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    for (let i = 1; i <= PRELOAD_RANGE; i++) {
      for (const index of [displaySelectedIndex + i, displaySelectedIndex - i]) {
        const image = filteredImages[index]
        if (!image) {
          continue
        }
        const url = getPreloadUrl(image, fitMode, customZoomPercent)
        if (preloadedUrlsRef.current.has(url)) {
          continue
        }
        preloadedUrlsRef.current.add(url)
        const img = new Image()
        img.src = url
        void img.decode().catch(() => {})
      }
    }
  }, [filteredImages, displaySelectedIndex, fitMode, customZoomPercent])
}
