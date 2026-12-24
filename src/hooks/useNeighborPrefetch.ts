import { useEffect, useRef } from 'react'
import type { FitMode, ImageItem } from '../types'
import { getDisplayUrl } from '../utils/display'

const PRELOAD_RANGE = 2
// Concurrent in-flight prefetch decodes. The prefetch URL is byte-identical to
// the display URL (so a completed prefetch is a memory-cache hit at arrival),
// which means it rides the scheduler's interactive lane — unbounded prefetches
// would therefore run alongside the displayed image with no lane cap. Capping
// here bounds that bypass without changing the URL the viewer will request.
const MAX_IN_FLIGHT = 4

// The prefetch MUST request the byte-identical URL the viewer will display:
// Chromium's memory cache keys on the full URL, so prefetching the preview
// while the viewer displays the original (small images, actual-size mode,
// deep zoom) is a guaranteed cache miss — the original streams cold at
// navigation time, exactly what prefetching exists to prevent. The decision
// therefore mirrors the viewer's own display decision, measured against the
// real stage element rather than the window (which includes toolbar and
// sidebar and would overestimate the stage on borderline fit cases).
export function getPreloadUrl(
  image: ImageItem,
  fitMode: FitMode,
  customZoomPercent: number,
  stageRef?: React.RefObject<HTMLDivElement>,
): string {
  const stage = stageRef?.current
  const stageSize = stage
    ? { width: stage.clientWidth, height: stage.clientHeight }
    : typeof window !== 'undefined'
      ? { width: window.innerWidth, height: window.innerHeight }
      : undefined
  return getDisplayUrl(image, fitMode, customZoomPercent, stageSize)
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
  stageRef: React.RefObject<HTMLDivElement>,
  folderKey: string,
): void {
  // Keyed on URL, not path: when the display decision flips an image between
  // preview and original (fit-mode change, zoom crossing the preview
  // resolution), the already-prefetched URL must not block prefetching the
  // newly correct one. Cleared when the folder changes — URLs from a previous
  // folder are never requested again and would otherwise accumulate for the
  // whole session.
  const preloadedUrlsRef = useRef<Set<string>>(new Set())
  const inFlightRef = useRef(0)

  useEffect(() => {
    preloadedUrlsRef.current.clear()
  }, [folderKey])

  useEffect(() => {
    for (let i = 1; i <= PRELOAD_RANGE; i++) {
      for (const index of [displaySelectedIndex + i, displaySelectedIndex - i]) {
        const image = filteredImages[index]
        if (!image) {
          continue
        }
        const url = getPreloadUrl(image, fitMode, customZoomPercent, stageRef)
        if (preloadedUrlsRef.current.has(url)) {
          continue
        }
        if (inFlightRef.current >= MAX_IN_FLIGHT) {
          continue
        }
        preloadedUrlsRef.current.add(url)
        inFlightRef.current++
        const img = new Image()
        img.src = url
        void img
          .decode()
          .catch(() => {})
          .finally(() => {
            inFlightRef.current--
          })
      }
    }
  }, [filteredImages, displaySelectedIndex, fitMode, customZoomPercent, stageRef, folderKey])
}
