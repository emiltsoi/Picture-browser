import { useCallback, useState } from 'react'
import type { ImageItem } from '../types'
import { getImageFileUrl } from '../utils/urls'

interface UseImageLoaderOptions {
  selectedImage: ImageItem | null
  renderedWidthRef: React.MutableRefObject<number>
}

export function useImageLoader({
  selectedImage,
  renderedWidthRef,
}: UseImageLoaderOptions) {
  const [naturalImageSize, setNaturalImageSize] = useState({ width: 0, height: 0 })
  // Initially selected means initially loading — the render-time reset below
  // only fires on CHANGES, so the mount state must be correct on its own.
  const [isImageLoading, setIsImageLoading] = useState(selectedImage !== null)
  const [imageLoadError, setImageLoadError] = useState(false)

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
