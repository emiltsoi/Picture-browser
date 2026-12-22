import { useCallback, useMemo } from 'react'
import type { ImageItem } from '../types'

// Translates between `images` (master list, what `selectedIndex` indexes into)
// and `filteredImages` (sorted/filtered view list) via path lookups. Path maps
// make each translation O(1) instead of O(n) findIndex scans.
export function useImageNavigation(
  images: ImageItem[],
  filteredImages: ImageItem[],
  setSelectedIndex: React.Dispatch<React.SetStateAction<number>>,
) {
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
      setSelectedIndex(index)
    }
  }, [filteredImages, imagesIndexByPath, setSelectedIndex])

  const goToPreviousImage = useCallback(() => {
    setSelectedIndex((current) => {
      const filteredIdx = filteredIndexByPath.get(images[current]?.path ?? '') ?? 0
      const prevIdx = Math.max(filteredIdx - 1, 0)
      return imagesIndexByPath.get(filteredImages[prevIdx]?.path ?? '') ?? current
    })
  }, [images, filteredImages, imagesIndexByPath, filteredIndexByPath, setSelectedIndex])

  const goToNextImage = useCallback(() => {
    setSelectedIndex((current) => {
      const filteredIdx = filteredIndexByPath.get(images[current]?.path ?? '') ?? 0
      const nextIdx = Math.min(filteredIdx + 1, filteredImages.length - 1)
      return imagesIndexByPath.get(filteredImages[nextIdx]?.path ?? '') ?? current
    })
  }, [images, filteredImages, imagesIndexByPath, filteredIndexByPath, setSelectedIndex])

  return { selectFilteredIndex, goToPreviousImage, goToNextImage }
}
