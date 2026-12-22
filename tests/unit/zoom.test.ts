import { describe, it, expect } from 'vitest'
import {
  clampZoomPercent,
  getRenderedImageSize,
  getClampedPicturePan,
  getDisplayZoomPercent,
} from '../../src/utils/zoom'

describe('zoom utilities', () => {
  describe('clampZoomPercent', () => {
    it('clamps values below minimum', () => {
      expect(clampZoomPercent(5)).toBe(10)
      expect(clampZoomPercent(0)).toBe(10)
      expect(clampZoomPercent(-100)).toBe(10)
    })

    it('clamps values above maximum', () => {
      expect(clampZoomPercent(900)).toBe(800)
      expect(clampZoomPercent(1000)).toBe(800)
    })

    it('returns valid values unchanged', () => {
      expect(clampZoomPercent(50)).toBe(50)
      expect(clampZoomPercent(100)).toBe(100)
      expect(clampZoomPercent(400)).toBe(400)
    })

    it('rounds to nearest integer', () => {
      expect(clampZoomPercent(45.6)).toBe(46)
      expect(clampZoomPercent(45.2)).toBe(45)
    })
  })

  describe('getRenderedImageSize', () => {
    const naturalSize = { width: 1920, height: 1080 }
    const viewport = { width: 1280, height: 720 }

    it('returns zero size for invalid natural dimensions', () => {
      expect(getRenderedImageSize({ width: 0, height: 1080 }, 'fit-screen', 100)).toEqual({ width: 0, height: 0 })
      expect(getRenderedImageSize({ width: 1920, height: 0 }, 'fit-screen', 100)).toEqual({ width: 0, height: 0 })
    })

    it('actual fit returns natural size', () => {
      const result = getRenderedImageSize(naturalSize, 'actual', 100)
      expect(result).toEqual(naturalSize)
    })

    it('fit-screen scales to fit viewport', () => {
      const result = getRenderedImageSize(naturalSize, 'fit-screen', 100, viewport)
      const scale = Math.min(viewport.width / naturalSize.width, viewport.height / naturalSize.height)
      expect(result.width).toBeCloseTo(naturalSize.width * scale)
      expect(result.height).toBeCloseTo(naturalSize.height * scale)
    })

    it('fit-width scales to viewport width', () => {
      const result = getRenderedImageSize(naturalSize, 'fit-width', 100, viewport)
      expect(result.width).toBe(viewport.width)
      expect(result.height).toBeCloseTo(naturalSize.height * (viewport.width / naturalSize.width))
    })

    it('fit-height scales to viewport height', () => {
      const result = getRenderedImageSize(naturalSize, 'fit-height', 100, viewport)
      expect(result.height).toBe(viewport.height)
      expect(result.width).toBeCloseTo(naturalSize.width * (viewport.height / naturalSize.height))
    })

    it('custom zoom applies percentage scale', () => {
      const result = getRenderedImageSize(naturalSize, 'custom', 50)
      expect(result.width).toBe(naturalSize.width * 0.5)
      expect(result.height).toBe(naturalSize.height * 0.5)
    })

    it('uses window dimensions when viewport not provided', () => {
      const result = getRenderedImageSize(naturalSize, 'fit-screen', 100)
      expect(result.width).toBeGreaterThan(0)
      expect(result.height).toBeGreaterThan(0)
    })
  })

  describe('getClampedPicturePan', () => {
    it('centers image when smaller than viewport', () => {
      const result = getClampedPicturePan(
        { x: 0, y: 0 },
        { width: 800, height: 600 },
        { width: 1920, height: 1080 }
      )
      expect(result).toEqual({ x: 0, y: 0 })
    })

    it('allows panning when image larger than viewport', () => {
      const result = getClampedPicturePan(
        { x: 100, y: 50 },
        { width: 2400, height: 1600 },
        { width: 1920, height: 1080 }
      )
      expect(result.x).toBe(100)
      expect(result.y).toBe(50)
    })

    it('clamps pan to maximum overflow', () => {
      const result = getClampedPicturePan(
        { x: 1000, y: 1000 },
        { width: 2400, height: 1600 },
        { width: 1920, height: 1080 }
      )
      const maxPanX = (2400 - 1920) / 2
      const maxPanY = (1600 - 1080) / 2
      expect(result.x).toBe(maxPanX)
      expect(result.y).toBe(maxPanY)
    })

    it('clamps negative pan to minimum overflow', () => {
      const result = getClampedPicturePan(
        { x: -1000, y: -1000 },
        { width: 2400, height: 1600 },
        { width: 1920, height: 1080 }
      )
      const maxPanX = (2400 - 1920) / 2
      const maxPanY = (1600 - 1080) / 2
      expect(result.x).toBe(-maxPanX)
      expect(result.y).toBe(-maxPanY)
    })
  })

  describe('getDisplayZoomPercent', () => {
    const naturalSize = { width: 1920, height: 1080 }

    it('returns custom zoom for invalid natural width', () => {
      const result = getDisplayZoomPercent(
        { width: 0, height: 1080 },
        'fit-screen',
        100,
        false,
        1920,
        1280
      )
      expect(result).toBe(100)
    })

    it('actual fit returns 100%', () => {
      const result = getDisplayZoomPercent(
        naturalSize,
        'actual',
        100,
        false,
        1920,
        1920
      )
      expect(result).toBe(100)
    })

    it('fit-screen uses provided viewport', () => {
      const viewport = { width: 1280, height: 720 }
      const rendered = getRenderedImageSize(naturalSize, 'fit-screen', 100, viewport)
      const result = getDisplayZoomPercent(
        naturalSize,
        'fit-screen',
        100,
        false,
        1920,
        rendered.width
      )
      const expected = Math.round((rendered.width / 1920) * 100)
      expect(result).toBe(expected)
    })

    it('fit-width uses provided viewport', () => {
      const viewport = { width: 1280, height: 720 }
      const rendered = getRenderedImageSize(naturalSize, 'fit-width', 100, viewport)
      const result = getDisplayZoomPercent(
        naturalSize,
        'fit-width',
        100,
        false,
        1920,
        rendered.width
      )
      const expected = Math.round((rendered.width / 1920) * 100)
      expect(result).toBe(expected)
    })

    it('fit-height uses provided viewport', () => {
      const viewport = { width: 1280, height: 720 }
      const rendered = getRenderedImageSize(naturalSize, 'fit-height', 100, viewport)
      const result = getDisplayZoomPercent(
        naturalSize,
        'fit-height',
        100,
        false,
        1920,
        rendered.width
      )
      const expected = Math.round((rendered.width / 1920) * 100)
      expect(result).toBe(expected)
    })

    it('custom returns customZoomPercent', () => {
      const result = getDisplayZoomPercent(
        naturalSize,
        'custom',
        150,
        false,
        1920,
        2880
      )
      expect(result).toBe(150)
    })

    it('picture mode computes correctly', () => {
      const result = getDisplayZoomPercent(
        naturalSize,
        'fit-screen',
        100,
        true,
        1920,
        1280
      )
      const rendered = getRenderedImageSize(naturalSize, 'fit-screen', 100)
      const expected = Math.round((rendered.width / 1920) * 100)
      expect(result).toBe(expected)
    })

    it('handles stale cached renderedWidth by using baseWidth', () => {
      const result = getDisplayZoomPercent(
        naturalSize,
        'fit-screen',
        100,
        false,
        1920,
        0 // stale renderedWidth
      )
      expect(result).toBeCloseTo((1920 / 1920) * 100)
    })

    it('returns custom zoom when baseWidth is invalid', () => {
      const result = getDisplayZoomPercent(
        naturalSize,
        'fit-screen',
        100,
        false,
        0,
        1280
      )
      expect(result).toBe(100)
    })

    it('clamps result to valid range', () => {
      const result = getDisplayZoomPercent(
        naturalSize,
        'fit-screen',
        100,
        false,
        1920,
        19200 // very large rendered width
      )
      expect(result).toBe(800) // MAX_CUSTOM_ZOOM
    })
  })
})
