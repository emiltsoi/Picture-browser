import { describe, it, expect } from 'vitest'
import { getRenderedImageSize } from '../../src/utils/zoom'

describe('Viewer Skeleton', () => {
  describe('getSkeletonStyle', () => {
    const lastNaturalSize = { width: 1920, height: 1080 }
    const viewport = { width: 1280, height: 720 }

    it('returns skeleton dimensions based on last natural size', () => {
      const skeletonSize = getRenderedImageSize(lastNaturalSize, 'fit-screen', 100, viewport)
      expect(skeletonSize.width).toBeGreaterThan(0)
      expect(skeletonSize.height).toBeGreaterThan(0)
    })

    it('scales skeleton to viewport for fit-screen mode', () => {
      const skeletonSize = getRenderedImageSize(lastNaturalSize, 'fit-screen', 100, viewport)
      const scale = Math.min(viewport.width / lastNaturalSize.width, viewport.height / lastNaturalSize.height)
      expect(skeletonSize.width).toBeCloseTo(lastNaturalSize.width * scale)
      expect(skeletonSize.height).toBeCloseTo(lastNaturalSize.height * scale)
    })

    it('scales skeleton to viewport width for fit-width mode', () => {
      const skeletonSize = getRenderedImageSize(lastNaturalSize, 'fit-width', 100, viewport)
      expect(skeletonSize.width).toBe(viewport.width)
      expect(skeletonSize.height).toBeCloseTo(lastNaturalSize.height * (viewport.width / lastNaturalSize.width))
    })

    it('scales skeleton to viewport height for fit-height mode', () => {
      const skeletonSize = getRenderedImageSize(lastNaturalSize, 'fit-height', 100, viewport)
      expect(skeletonSize.height).toBe(viewport.height)
      expect(skeletonSize.width).toBeCloseTo(lastNaturalSize.width * (viewport.height / lastNaturalSize.height))
    })

    it('uses natural size for actual mode', () => {
      const skeletonSize = getRenderedImageSize(lastNaturalSize, 'actual', 100, viewport)
      expect(skeletonSize.width).toBe(lastNaturalSize.width)
      expect(skeletonSize.height).toBe(lastNaturalSize.height)
    })

    it('applies custom zoom percentage', () => {
      const skeletonSize = getRenderedImageSize(lastNaturalSize, 'custom', 50, viewport)
      expect(skeletonSize.width).toBe(lastNaturalSize.width * 0.5)
      expect(skeletonSize.height).toBe(lastNaturalSize.height * 0.5)
    })

    it('returns zero size when last natural size is invalid', () => {
      const skeletonSize = getRenderedImageSize({ width: 0, height: 0 }, 'fit-screen', 100, viewport)
      expect(skeletonSize.width).toBe(0)
      expect(skeletonSize.height).toBe(0)
    })
  })
})
