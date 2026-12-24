import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useNeighborPrefetch, getPreloadUrl } from '../../src/hooks/useNeighborPrefetch'
import type { ImageItem } from '../../src/types'

function makeImage(path: string, width: number, height = width): ImageItem {
  return {
    path,
    name: path.split(/[\\/]/).pop() ?? path,
    size: 1,
    modifiedTime: 1000,
    width,
    height,
    resolution: width * height,
    mimeType: 'image/jpeg',
    isAnimated: false,
  }
}

describe('getPreloadUrl', () => {
  it('mirrors the display decision: small images prefetch the ORIGINAL, not the preview', () => {
    // Regression for the round-2 mismatch: a ≤2560px image displays the
    // original bytes (shouldUseOriginal), so prefetching the preview URL was
    // a guaranteed memory-cache miss on navigation.
    const small = makeImage('/a/small.jpg', 1600)
    expect(getPreloadUrl(small, 'fit-screen', 100)).toMatch(/^pbimg:/)
  })

  it('large images in fit-screen prefetch the preview', () => {
    const large = makeImage('/a/large.jpg', 6000)
    expect(getPreloadUrl(large, 'fit-screen', 100)).toMatch(/^pbprev:/)
  })

  it('actual-size mode always prefetches the original', () => {
    const large = makeImage('/a/large.jpg', 6000)
    expect(getPreloadUrl(large, 'actual', 100)).toMatch(/^pbimg:/)
  })

  it('deep custom zoom prefetches the original', () => {
    const large = makeImage('/a/large.jpg', 6000)
    expect(getPreloadUrl(large, 'custom', 400)).toMatch(/^pbimg:/)
  })

  it('animated images always prefetch the original', () => {
    const gif = { ...makeImage('/a/anim.gif', 6000), isAnimated: true, mimeType: 'image/gif' }
    expect(getPreloadUrl(gif, 'fit-screen', 100)).toMatch(/^pbimg:/)
  })
})

describe('useNeighborPrefetch', () => {
  function collectSrcs(): string[] {
    return (window as unknown as { __prefetchSrcs: string[] }).__prefetchSrcs
  }

  function installImageSpy() {
    const srcs: string[] = []
    ;(window as unknown as { __prefetchSrcs: string[] }).__prefetchSrcs = srcs
    const Original = window.Image
    class SpyImage {
      #src = ''
      set src(value: string) {
        this.#src = value
        srcs.push(value)
      }
      get src() {
        return this.#src
      }
      decode() {
        return Promise.resolve()
      }
    }
    window.Image = SpyImage as unknown as typeof Image
    return () => {
      window.Image = Original
    }
  }

  it('re-prefetches when a fit-mode change flips the display decision', () => {
    const restore = installImageSpy()
    try {
      const images = [0, 1, 2, 3, 4].map((i) => makeImage(`/a/${i}.jpg`, 6000))
      const { rerender } = renderHook(
        ({ fitMode }: { fitMode: 'fit-screen' | 'actual' }) =>
          useNeighborPrefetch(images, 2, fitMode, 100),
        { initialProps: { fitMode: 'fit-screen' as 'fit-screen' | 'actual' } },
      )
      const fitScreenCount = collectSrcs().length
      expect(fitScreenCount).toBeGreaterThan(0)
      expect(collectSrcs().every((src) => src.startsWith('pbprev:'))).toBe(true)

      rerender({ fitMode: 'actual' })

      const added = collectSrcs().slice(fitScreenCount)
      expect(added.length).toBeGreaterThan(0)
      expect(added.every((src) => src.startsWith('pbimg:'))).toBe(true)
    } finally {
      restore()
    }
  })

  it('does not duplicate prefetches for an unchanged decision', () => {
    const restore = installImageSpy()
    try {
      const images = [0, 1, 2, 3, 4].map((i) => makeImage(`/a/${i}.jpg`, 6000))
      const { rerender } = renderHook(
        ({ index }: { index: number }) => useNeighborPrefetch(images, index, 'fit-screen', 100),
        { initialProps: { index: 2 } },
      )
      const count = collectSrcs().length
      rerender({ index: 2 })
      expect(collectSrcs().length).toBe(count)
    } finally {
      restore()
    }
  })
})
