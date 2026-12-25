import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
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
  const noStage = { current: null } as React.RefObject<HTMLDivElement>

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

  it('re-prefetches when a fit-mode change flips the display decision', async () => {
    const restore = installImageSpy()
    try {
      const images = [0, 1, 2, 3, 4].map((i) => makeImage(`/a/${i}.jpg`, 6000))
      const { rerender } = renderHook(
        ({ fitMode }: { fitMode: 'fit-screen' | 'actual' }) =>
          useNeighborPrefetch(images, 2, fitMode, 100, noStage, '/a'),
        { initialProps: { fitMode: 'fit-screen' as 'fit-screen' | 'actual' } },
      )
      const fitScreenCount = collectSrcs().length
      expect(fitScreenCount).toBeGreaterThan(0)
      expect(collectSrcs().every((src) => src.startsWith('pbprev:'))).toBe(true)

      await act(async () => {
        rerender({ fitMode: 'actual' })
      })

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
        ({ index }: { index: number }) => useNeighborPrefetch(images, index, 'fit-screen', 100, noStage, '/a'),
        { initialProps: { index: 2 } },
      )
      const count = collectSrcs().length
      rerender({ index: 2 })
      expect(collectSrcs().length).toBe(count)
    } finally {
      restore()
    }
  })

  it('caps concurrent in-flight prefetches at four', () => {
    // The prefetch URL is byte-identical to the display URL, so it rides the
    // scheduler's interactive lane; without a cap a browsing burst would run
    // unbounded prefetches alongside the displayed image.
    const srcs: string[] = []
    ;(window as unknown as { __prefetchSrcs: string[] }).__prefetchSrcs = srcs
    const Original = window.Image
    class PendingImage {
      #src = ''
      set src(value: string) {
        this.#src = value
        srcs.push(value)
      }
      get src() {
        return this.#src
      }
      decode() {
        // Never settles: every prefetch stays in flight for the test.
        return new Promise<void>(() => {})
      }
    }
    window.Image = PendingImage as unknown as typeof Image
    try {
      const images = Array.from({ length: 10 }, (_, i) => makeImage(`/a/${i}.jpg`, 6000))
      const { rerender } = renderHook(
        ({ index }: { index: number }) => useNeighborPrefetch(images, index, 'fit-screen', 100, noStage, '/a'),
        { initialProps: { index: 0 } },
      )
      // Walk positions 0..5: each step adds one new neighbour URL until the
      // in-flight cap (4) is reached; the fifth neighbour must be skipped.
      for (let index = 1; index <= 5; index++) {
        rerender({ index })
      }
      expect(srcs.length).toBe(4)
    } finally {
      window.Image = Original
    }
  })

  it('clears the prefetched set when the folder changes', async () => {
    const restore = installImageSpy()
    try {
      const images = [0, 1, 2, 3, 4].map((i) => makeImage(`/a/${i}.jpg`, 6000))
      const { rerender } = renderHook(
        ({ folder }: { folder: string }) => useNeighborPrefetch(images, 2, 'fit-screen', 100, noStage, folder),
        { initialProps: { folder: '/a' } },
      )
      const count = collectSrcs().length
      await act(async () => {
        rerender({ folder: '/b' })
      })
      // Same URLs, new folder: the stale entries must not suppress them.
      expect(collectSrcs().length).toBe(count * 2)
    } finally {
      restore()
    }
  })

  it('resumes skipped prefetches once an in-flight decode completes', async () => {
    const srcs: string[] = []
    const resolvers: Array<() => void> = []
    const Original = window.Image
    class DeferredImage {
      #src = ''
      set src(value: string) {
        this.#src = value
        srcs.push(value)
      }
      get src() {
        return this.#src
      }
      decode() {
        return new Promise<void>((resolve) => {
          resolvers.push(resolve)
        })
      }
    }
    window.Image = DeferredImage as unknown as typeof Image
    try {
      const images = Array.from({ length: 10 }, (_, i) => makeImage(`/a/${i}.jpg`, 6000))
      const { rerender } = renderHook(
        ({ index }: { index: number }) => useNeighborPrefetch(images, index, 'fit-screen', 100, noStage, '/a'),
        { initialProps: { index: 0 } },
      )
      for (let index = 1; index <= 5; index++) {
        rerender({ index })
      }
      // Cap holds at 4 in flight while nothing has settled.
      expect(srcs.length).toBe(4)

      // Settling one decode frees a slot and automatically starts the next neighbor.
      await act(async () => {
        resolvers[0]()
      })
      expect(srcs.length).toBe(5)
    } finally {
      window.Image = Original
    }
  })

  it('does not schedule continuation prefetches after unmount', async () => {
    const srcs: string[] = []
    const resolvers: Array<() => void> = []
    const Original = window.Image
    class DeferredImage {
      #src = ''
      set src(value: string) {
        this.#src = value
        srcs.push(value)
      }
      get src() {
        return this.#src
      }
      decode() {
        return new Promise<void>((resolve) => {
          resolvers.push(resolve)
        })
      }
    }
    window.Image = DeferredImage as unknown as typeof Image
    try {
      const images = Array.from({ length: 10 }, (_, i) => makeImage(`/a/${i}.jpg`, 6000))
      const { rerender, unmount } = renderHook(
        ({ index }: { index: number }) => useNeighborPrefetch(images, index, 'fit-screen', 100, noStage, '/a'),
        { initialProps: { index: 0 } },
      )
      for (let index = 1; index <= 5; index++) {
        rerender({ index })
      }
      expect(srcs.length).toBe(4)

      unmount()
      await act(async () => {
        resolvers.forEach((resolve) => resolve())
      })
      expect(srcs.length).toBe(4)
    } finally {
      window.Image = Original
    }
  })

  it('evicts the least recently used tracked URL once over 64 entries', async () => {
    const restore = installImageSpy()
    try {
      const images = Array.from({ length: 70 }, (_, i) => makeImage(`/a/${i}.jpg`, 6000))
      const { rerender } = renderHook(
        ({ index }: { index: number }) => useNeighborPrefetch(images, index, 'fit-screen', 100, noStage, '/a'),
        { initialProps: { index: 0 } },
      )

      // Walk through all 70 images so more than 64 unique URLs are tracked.
      for (let index = 1; index < 70; index++) {
        await act(async () => {
          rerender({ index })
        })
      }

      const srcs = collectSrcs()
      const recentUrl = getPreloadUrl(images[68], 'fit-screen', 100, noStage)
      const evictedUrl = getPreloadUrl(images[1], 'fit-screen', 100, noStage)
      const countBeforeRecent = srcs.filter((s) => s === recentUrl).length
      const countBeforeEvicted = srcs.filter((s) => s === evictedUrl).length

      // Visiting near index 69 should not re-prefetch the still-tracked recent URL.
      await act(async () => {
        rerender({ index: 69 })
      })
      expect(srcs.filter((s) => s === recentUrl).length).toBe(countBeforeRecent)

      // Visiting index 0 should re-prefetch index 1 because it was evicted.
      await act(async () => {
        rerender({ index: 0 })
      })
      expect(srcs.filter((s) => s === evictedUrl).length).toBe(countBeforeEvicted + 1)
    } finally {
      restore()
    }
  })
})
