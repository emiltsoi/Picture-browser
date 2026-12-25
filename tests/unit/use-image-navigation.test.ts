import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useState } from 'react'
import { useImageNavigation } from '../../src/hooks/useImageNavigation'
import type { ImageItem } from '../../src/types'

function makeImage(path: string): ImageItem {
  return {
    path,
    name: path.split('/').pop() ?? path,
    size: 1,
    modifiedTime: 0,
    width: 1,
    height: 1,
    resolution: 1,
    mimeType: 'image/jpeg',
    isAnimated: false,
  }
}

function setup() {
  const images = [makeImage('/a/1.jpg'), makeImage('/a/2.jpg'), makeImage('/a/3.jpg')]
  return renderHook(() => {
    const [selectedIndex, setSelectedIndex] = useState(0)
    const nav = useImageNavigation(images, images, setSelectedIndex)
    return { selectedIndex, ...nav }
  })
}

describe('useImageNavigation direction tracking', () => {
  it('moving forward reports direction 1', () => {
    const { result } = setup()
    act(() => result.current.goToNextImage())
    expect(result.current.directionRef.current).toBe(1)
  })

  it('moving backward reports direction -1', () => {
    const { result } = setup()
    act(() => result.current.goToNextImage())
    act(() => result.current.goToPreviousImage())
    expect(result.current.directionRef.current).toBe(-1)
  })

  it('jumps derive direction from actual index movement', () => {
    const { result } = setup()
    act(() => result.current.selectFilteredIndex(2))
    expect(result.current.directionRef.current).toBe(1)
    act(() => result.current.selectFilteredIndex(0))
    expect(result.current.directionRef.current).toBe(-1)
  })

  it('keeps callbacks referentially stable across image list updates and reads latest lists', () => {
    const initialImages = [makeImage('/a/1.jpg'), makeImage('/a/2.jpg')]
    const { result, rerender } = renderHook(
      ({ images, filtered }: { images: ImageItem[]; filtered: ImageItem[] }) => {
        const [selectedIndex, setSelectedIndex] = useState(0)
        const nav = useImageNavigation(images, filtered, setSelectedIndex)
        return { selectedIndex, ...nav }
      },
      { initialProps: { images: initialImages, filtered: initialImages } },
    )

    const initialSelect = result.current.selectFilteredIndex
    const initialPrev = result.current.goToPreviousImage
    const initialNext = result.current.goToNextImage

    // Simulate a metadata batch replacing array/item references and adding an item.
    const updatedImages = [
      { ...makeImage('/a/1.jpg'), size: 100 },
      { ...makeImage('/a/2.jpg'), size: 200 },
      { ...makeImage('/a/3.jpg'), size: 300 },
    ]
    const reversedFiltered = [...updatedImages].reverse()
    rerender({ images: updatedImages, filtered: reversedFiltered })

    expect(result.current.selectFilteredIndex).toBe(initialSelect)
    expect(result.current.goToPreviousImage).toBe(initialPrev)
    expect(result.current.goToNextImage).toBe(initialNext)

    // Selecting filtered index 0 should pick the first item in the UPDATED filtered list (index 2 in master).
    act(() => result.current.selectFilteredIndex(0))
    expect(result.current.selectedIndex).toBe(2)

    // Moving next in the reversed filtered list moves to index 1 in master.
    act(() => result.current.goToNextImage())
    expect(result.current.selectedIndex).toBe(1)
  })
})
