import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { ImageItem } from '../types'

// Translates between `images` (master list, what `selectedIndex` indexes into)
// and `filteredImages` (sorted/filtered view list) via path lookups. Path maps
// make each translation O(1) instead of O(n) findIndex scans.
//
// Also tracks the visual direction of travel: slideshow slide transitions
// need to know which way images are moving through the list. Next/prev are
// intrinsic; jumps derive the sign from the actual index movement, which is
// correct even for shuffle and reverse-order playback.
export function useImageNavigation(
  images: ImageItem[],
  filteredImages: ImageItem[],
  setSelectedIndex: React.Dispatch<React.SetStateAction<number>>,
) {
  const directionRef = useRef<1 | -1>(1)
  const imagesIndexByPath = useMemo(
    () => new Map(images.map((img, i) => [img.path, i])),
    [images],
  )
  const filteredIndexByPath = useMemo(
    () => new Map(filteredImages.map((img, i) => [img.path, i])),
    [filteredImages],
  )

  // Keep latest lists and lookup maps in a ref so the returned callbacks stay
  // referentially stable across metadata batches and don't invalidate memoized
  // thumbnail items in Sidebar.
  const navRef = useRef({
    images,
    filteredImages,
    imagesIndexByPath,
    filteredIndexByPath,
  })
  useEffect(() => {
    navRef.current = {
      images,
      filteredImages,
      imagesIndexByPath,
      filteredIndexByPath,
    }
  }, [images, filteredImages, imagesIndexByPath, filteredIndexByPath])

  const selectFilteredIndex = useCallback((filteredIndex: number) => {
    const {
      images: currentImages,
      filteredImages: currentFilteredImages,
      imagesIndexByPath: currentImagesIndexByPath,
      filteredIndexByPath: currentFilteredIndexByPath,
    } = navRef.current
    const item = currentFilteredImages[filteredIndex]
    if (!item) {
      return
    }
    const index = currentImagesIndexByPath.get(item.path)
    if (index !== undefined) {
      setSelectedIndex((current) => {
        // Direction is the sign of the actual visual movement — honest even
        // for shuffle jumps and reverse-order playback. (Setting a ref in an
        // updater is a side effect, but idempotent under StrictMode replays.)
        const currentFiltered = currentFilteredIndexByPath.get(currentImages[current]?.path ?? '') ?? 0
        if (filteredIndex !== currentFiltered) {
          directionRef.current = filteredIndex < currentFiltered ? -1 : 1
        }
        return index
      })
    }
  }, [setSelectedIndex])

  const goToPreviousImage = useCallback(() => {
    directionRef.current = -1
    setSelectedIndex((current) => {
      const {
        images: currentImages,
        filteredImages: currentFilteredImages,
        imagesIndexByPath: currentImagesIndexByPath,
        filteredIndexByPath: currentFilteredIndexByPath,
      } = navRef.current
      const filteredIdx = currentFilteredIndexByPath.get(currentImages[current]?.path ?? '') ?? 0
      const prevIdx = Math.max(filteredIdx - 1, 0)
      return currentImagesIndexByPath.get(currentFilteredImages[prevIdx]?.path ?? '') ?? current
    })
  }, [setSelectedIndex])

  const goToNextImage = useCallback(() => {
    directionRef.current = 1
    setSelectedIndex((current) => {
      const {
        images: currentImages,
        filteredImages: currentFilteredImages,
        imagesIndexByPath: currentImagesIndexByPath,
        filteredIndexByPath: currentFilteredIndexByPath,
      } = navRef.current
      const filteredIdx = currentFilteredIndexByPath.get(currentImages[current]?.path ?? '') ?? 0
      const nextIdx = Math.min(filteredIdx + 1, currentFilteredImages.length - 1)
      return currentImagesIndexByPath.get(currentFilteredImages[nextIdx]?.path ?? '') ?? current
    })
  }, [setSelectedIndex])

  return { selectFilteredIndex, goToPreviousImage, goToNextImage, directionRef }
}
