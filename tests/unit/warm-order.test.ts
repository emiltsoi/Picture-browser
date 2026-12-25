import { describe, it, expect } from 'vitest'
import { previewWarmOrder } from '../../src/utils/warm-order'
import type { ImageItem } from '../../src/types'

function makeImage(index: number, overrides: Partial<ImageItem> = {}): ImageItem {
  return {
    path: `/img/${index}.jpg`,
    name: `${index}.jpg`,
    size: 1000,
    modifiedTime: 0,
    width: 6000,
    height: 4000,
    resolution: 24_000_000,
    mimeType: 'image/jpeg',
    isAnimated: false,
    ...overrides,
  }
}

const ten = Array.from({ length: 10 }, (_, i) => makeImage(i))

describe('previewWarmOrder', () => {
  it('excludes the current image itself', () => {
    const result = previewWarmOrder(ten, 5)
    expect(result.map((img) => img.path)).not.toContain('/img/5.jpg')
    expect(result).toHaveLength(9)
  })

  it('orders by distance with forward bias', () => {
    const paths = previewWarmOrder(ten, 5).map((img) => img.path)
    // Forward distances count half: +1 (key .5), +2 (key 1), -1 (key 1), +3 (1.5)...
    expect(paths[0]).toBe('/img/6.jpg')
    // +2 and -1 tie at key 1; index order breaks the tie so -1 (index 4) comes first.
    expect(paths.slice(1, 3).sort()).toEqual(['/img/4.jpg', '/img/7.jpg'])
  })

  it('skips animated images and SVGs entirely', () => {
    const images = [
      makeImage(0),
      makeImage(1, { isAnimated: true }),
      makeImage(2, { mimeType: 'image/svg+xml' }),
      makeImage(3),
    ]
    const paths = previewWarmOrder(images, 0).map((img) => img.path)
    expect(paths).toEqual(['/img/3.jpg'])
  })

  it('handles the start of the album (no backward candidates)', () => {
    const paths = previewWarmOrder(ten, 0).map((img) => img.path)
    expect(paths[0]).toBe('/img/1.jpg')
    expect(paths[1]).toBe('/img/2.jpg')
    expect(paths).toHaveLength(9)
  })

  it('handles the end of the album', () => {
    const paths = previewWarmOrder(ten, 9).map((img) => img.path)
    expect(paths[0]).toBe('/img/8.jpg')
    expect(paths).toHaveLength(9)
  })

  it('handles a two-image album', () => {
    const paths = previewWarmOrder(ten.slice(0, 2), 0).map((img) => img.path)
    expect(paths).toEqual(['/img/1.jpg'])
  })

  it('skips images with metadataPending set to true', () => {
    const images = [
      makeImage(0),
      makeImage(1, { metadataPending: true }),
      makeImage(2),
      makeImage(3, { metadataPending: false }),
    ]
    const paths = previewWarmOrder(images, 0).map((img) => img.path)
    expect(paths).toEqual(['/img/2.jpg', '/img/3.jpg'])
  })

  it('caps output to the default limit of 150 on large albums', () => {
    const many = Array.from({ length: 1000 }, (_, i) => makeImage(i))
    const result = previewWarmOrder(many, 500)
    expect(result).toHaveLength(150)
    // Closest forward item is first, and none are the current index.
    expect(result[0].path).toBe('/img/501.jpg')
    expect(result.map((img) => img.path)).not.toContain('/img/500.jpg')
  })

  it('matches full sort order for the horizon window with an explicit limit', () => {
    const many = Array.from({ length: 400 }, (_, i) => makeImage(i))
    const bounded = previewWarmOrder(many, 200, 20).map((img) => img.path)
    const fullTop20 = previewWarmOrder(many, 200, Number.POSITIVE_INFINITY)
      .slice(0, 20)
      .map((img) => img.path)
    expect(bounded).toEqual(fullTop20)
  })

  it('skips images that already fit within PREVIEW_LONG_EDGE (<= 2560px) and keeps unknown or larger ones', () => {
    const images = [
      makeImage(0),
      makeImage(1, { width: 2560, height: 1440 }),
      makeImage(2, { width: 1920, height: 2560 }),
      makeImage(3, { width: 1200, height: 800 }),
      makeImage(4, { width: 2561, height: 1440 }),
      makeImage(5, { width: null, height: null, resolution: null }),
    ]
    const paths = previewWarmOrder(images, 0).map((img) => img.path)
    expect(paths).toEqual(['/img/4.jpg', '/img/5.jpg'])
  })

  it('returns empty array when limit is non-positive', () => {
    expect(previewWarmOrder(ten, 2, 0)).toEqual([])
    expect(previewWarmOrder(ten, 2, -5)).toEqual([])
  })
})
