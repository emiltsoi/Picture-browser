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
})
