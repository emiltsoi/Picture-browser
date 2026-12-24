import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useImageLoader } from '../../src/hooks/useImageLoader'
import type { ImageItem } from '../../src/types'

function makeImage(path: string, width: number | null = null): ImageItem {
  return {
    path,
    name: path.split(/[\\/]/).pop() ?? path,
    size: 1,
    modifiedTime: 1000,
    width,
    height: width,
    resolution: width !== null ? width * width : null,
    mimeType: 'image/jpeg',
    isAnimated: false,
  }
}

function renderLoader(initial: { selectedImage: ImageItem | null; filteredImages: ImageItem[] }) {
  return renderHook(
    ({ selectedImage, filteredImages }) =>
      useImageLoader({
        selectedImage,
        filteredImages,
        displaySelectedIndex: 0,
        renderedWidthRef: { current: 0 } as React.MutableRefObject<number>,
      }),
    { initialProps: initial },
  )
}

describe('useImageLoader', () => {
  it('derives a pbimg URL synchronously', () => {
    const image = makeImage('/a/1.jpg')
    const { result } = renderLoader({ selectedImage: image, filteredImages: [image] })

    expect(result.current.selectedImageUrl).toBe('pbimg://local/?path=%2Fa%2F1.jpg&v=1000&sz=1')
    expect(result.current.isImageLoading).toBe(true)
  })

  it('clears loading on image load', () => {
    const image = makeImage('/a/1.jpg')
    const { result } = renderLoader({ selectedImage: image, filteredImages: [image] })

    const img = { naturalWidth: 800, naturalHeight: 600, getBoundingClientRect: () => ({ width: 640 }) }
    act(() => {
      result.current.onImageLoad({ currentTarget: img } as unknown as React.SyntheticEvent<HTMLImageElement>)
    })

    expect(result.current.isImageLoading).toBe(false)
    expect(result.current.naturalImageSize).toEqual({ width: 800, height: 600 })
  })

  it('does not reset loading when the item object is replaced with the same path', () => {
    // Regression: the background dimension fill replaces ImageItem objects in
    // place. A same-path identity swap must not flip isImageLoading back to
    // true — no load event would ever fire for an unchanged src.
    const before = makeImage('/a/1.jpg')
    const { result, rerender } = renderLoader({ selectedImage: before, filteredImages: [before] })

    const img = { naturalWidth: 800, naturalHeight: 600, getBoundingClientRect: () => ({ width: 640 }) }
    act(() => {
      result.current.onImageLoad({ currentTarget: img } as unknown as React.SyntheticEvent<HTMLImageElement>)
    })
    expect(result.current.isImageLoading).toBe(false)

    const after = { ...makeImage('/a/1.jpg'), width: 800, height: 600, resolution: 480000 }
    rerender({ selectedImage: after, filteredImages: [after] })

    expect(result.current.isImageLoading).toBe(false)
    expect(result.current.naturalImageSize).toEqual({ width: 800, height: 600 })
  })

  it('resets loading when a different path is selected', () => {
    const first = makeImage('/a/1.jpg')
    const second = makeImage('/a/2.jpg')
    const { result, rerender } = renderLoader({ selectedImage: first, filteredImages: [first, second] })

    const img = { naturalWidth: 800, naturalHeight: 600, getBoundingClientRect: () => ({ width: 640 }) }
    act(() => {
      result.current.onImageLoad({ currentTarget: img } as unknown as React.SyntheticEvent<HTMLImageElement>)
    })

    rerender({ selectedImage: second, filteredImages: [first, second] })

    expect(result.current.isImageLoading).toBe(true)
    expect(result.current.naturalImageSize).toEqual({ width: 0, height: 0 })
    expect(result.current.selectedImageUrl).toBe('pbimg://local/?path=%2Fa%2F2.jpg&v=1000&sz=1')
  })

  it('a load event right after navigation leaves correct final state', () => {
    // The memory-cached fast path: the load dispatch can race React's passive
    // effects in a real browser. The render-time reset must already have
    // happened, so the handler's state is final. (The test environment
    // flushes effects eagerly, so this pins the behavioral invariant rather
    // than reproducing the task-queue ordering itself.)
    const first = makeImage('/a/1.jpg')
    const second = makeImage('/a/2.jpg')
    const { result, rerender } = renderLoader({ selectedImage: first, filteredImages: [first, second] })

    rerender({ selectedImage: second, filteredImages: [first, second] })

    const img = { naturalWidth: 1024, naturalHeight: 768, getBoundingClientRect: () => ({ width: 640 }) }
    act(() => {
      result.current.onImageLoad({ currentTarget: img } as unknown as React.SyntheticEvent<HTMLImageElement>)
    })

    expect(result.current.isImageLoading).toBe(false)
    expect(result.current.naturalImageSize).toEqual({ width: 1024, height: 768 })
  })

  it('is loading from the very first render when an image is initially selected', () => {
    const image = makeImage('/a/1.jpg')
    const { result } = renderLoader({ selectedImage: image, filteredImages: [image] })

    expect(result.current.isImageLoading).toBe(true)
    expect(result.current.naturalImageSize).toEqual({ width: 0, height: 0 })
  })
})
