import { useCallback, useEffect, useRef, useState } from 'react'
import type { ImageItem } from '../types'
import { getImageFileUrl, getPreviewUrl } from '../utils/urls'

const PRELOAD_RANGE = 2

// Neighbors are prefetched through the fast preview cache whenever they would
// display as previews — decoding a ~6MP preview is ~6x cheaper than a 24MP
// original, and preview bitmaps are small enough to survive in memory cache.
// Animated/vector images always use original bytes (previews are static).
function getPreloadUrl(image: ImageItem): string {
  if (image.isAnimated || image.mimeType === 'image/svg+xml') {
    return getImageFileUrl(image.path, image.modifiedTime, image.size)
  }
  // Must be byte-identical to the display URL: Chromium's memory cache keys on
  // the full URL, so a prefetch marked any differently would never produce a
  // cache hit when the user navigates onto the image.
  return getPreviewUrl(image.path, image.modifiedTime, image.size)
}

interface UseImageLoaderOptions {
  selectedImage: ImageItem | null
  filteredImages: ImageItem[]
  displaySelectedIndex: number
  renderedWidthRef: React.MutableRefObject<number>
}

export function useImageLoader({
  selectedImage,
  filteredImages,
  displaySelectedIndex,
  renderedWidthRef,
}: UseImageLoaderOptions) {
  const [naturalImageSize, setNaturalImageSize] = useState({ width: 0, height: 0 })
  // Initially selected means initially loading — the render-time reset below
  // only fires on CHANGES, so the mount state must be correct on its own.
  const [isImageLoading, setIsImageLoading] = useState(selectedImage !== null)
  const [imageLoadError, setImageLoadError] = useState(false)
  const preloadedPathsRef = useRef<Set<string>>(new Set())

  // The pbimg:// protocol streams the file in the main process, so the URL is
  // derived synchronously — no async resolve step or JS-side URL cache.
  const selectedImageUrl = selectedImage ? getImageFileUrl(selectedImage.path, selectedImage.modifiedTime, selectedImage.size) : ''

  // Keyed on path, not object identity — background dimension fills replace
  // item objects in place, and re-setting isImageLoading for an unchanged src
  // would leave the spinner up forever (no load event fires twice).
  //
  // Reset synchronously during render (React's adjust-state-during-render
  // pattern), NOT in a passive effect: for a memory-cached image the load
  // event can fire before passive effects flush, and the late reset then
  // clobbered the already-applied loaded state — spinner stuck forever,
  // dimensions zeroed. Render-time reset always wins because it precedes
  // the commit that even enables the load.
  const selectedPath = selectedImage?.path ?? null
  const [prevSelectedPath, setPrevSelectedPath] = useState(selectedPath)
  if (prevSelectedPath !== selectedPath) {
    setPrevSelectedPath(selectedPath)
    setNaturalImageSize({ width: 0, height: 0 })
    setIsImageLoading(selectedPath !== null)
    setImageLoadError(false)
  }

  // Preload ±PRELOAD_RANGE neighbors within the filtered list so navigation
  // after tag filtering hits Chromium's image cache instead of reading disk.
  useEffect(() => {
    for (let i = 1; i <= PRELOAD_RANGE; i++) {
      for (const index of [displaySelectedIndex + i, displaySelectedIndex - i]) {
        const image = filteredImages[index]
        if (!image || preloadedPathsRef.current.has(image.path)) {
          continue
        }
        preloadedPathsRef.current.add(image.path)
        const img = new Image()
        img.src = getPreloadUrl(image)
        void img.decode().catch(() => {})
      }
    }
  }, [filteredImages, displaySelectedIndex])

  const onImageLoad = useCallback((event: React.SyntheticEvent<HTMLImageElement>) => {
    setNaturalImageSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })
    renderedWidthRef.current = event.currentTarget.getBoundingClientRect().width
    setIsImageLoading(false)
  }, [renderedWidthRef])

  const onImageError = useCallback(() => {
    setIsImageLoading(false)
    setImageLoadError(true)
  }, [])

  return { selectedImageUrl, naturalImageSize, isImageLoading, imageLoadError, onImageLoad, onImageError }
}
