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
})
