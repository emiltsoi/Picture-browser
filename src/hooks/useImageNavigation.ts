import { useCallback, useMemo, useRef } from 'react'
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

  const selectFilteredIndex = useCallback((filteredIndex: number) => {
    const item = filteredImages[filteredIndex]
    if (!item) {
      return
    }
    const index = imagesIndexByPath.get(item.path)
    if (index !== undefined) {
      setSelectedIndex((current) => {
        // Direction is the sign of the actual visual movement — honest even
        // for shuffle jumps and reverse-order playback. (Setting a ref in an
        // updater is a side effect, but idempotent under StrictMode replays.)
        const currentFiltered = filteredIndexByPath.get(images[current]?.path ?? '') ?? 0
        if (filteredIndex !== currentFiltered) {
          directionRef.current = filteredIndex < currentFiltered ? -1 : 1
        }
        return index
      })
    }
  }, [filteredImages, images, imagesIndexByPath, filteredIndexByPath, setSelectedIndex])

  const goToPreviousImage = useCallback(() => {
    directionRef.current = -1
    setSelectedIndex((current) => {
      const filteredIdx = filteredIndexByPath.get(images[current]?.path ?? '') ?? 0
      const prevIdx = Math.max(filteredIdx - 1, 0)
      return imagesIndexByPath.get(filteredImages[prevIdx]?.path ?? '') ?? current
    })
  }, [images, filteredImages, imagesIndexByPath, filteredIndexByPath, setSelectedIndex])

  const goToNextImage = useCallback(() => {
    directionRef.current = 1
    setSelectedIndex((current) => {
      const filteredIdx = filteredIndexByPath.get(images[current]?.path ?? '') ?? 0
      const nextIdx = Math.min(filteredIdx + 1, filteredImages.length - 1)
      return imagesIndexByPath.get(filteredImages[nextIdx]?.path ?? '') ?? current
    })
  }, [images, filteredImages, imagesIndexByPath, filteredIndexByPath, setSelectedIndex])

  return { selectFilteredIndex, goToPreviousImage, goToNextImage, directionRef }
}
