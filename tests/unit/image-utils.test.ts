import { describe, it, expect } from 'vitest'
import { getDisplaySelectedIndex } from '../../src/utils/image'
import type { ImageItem } from '../../src/types'

describe('image utilities', () => {
  describe('getDisplaySelectedIndex', () => {
    const mockImages: ImageItem[] = [
      {
        path: '/test/image1.jpg',
        name: 'image1.jpg',
        size: 1024000,
        modifiedTime: 1704067200000,
        width: 1920,
        height: 1080,
        resolution: 2073600,
        mimeType: 'image/jpeg',
        isAnimated: false,
      },
      {
        path: '/test/image2.jpg',
        name: 'image2.jpg',
        size: 2048000,
        modifiedTime: 1704067200000,
        width: 1280,
        height: 720,
        resolution: 921600,
        mimeType: 'image/jpeg',
        isAnimated: false,
      },
      {
        path: '/test/image3.jpg',
        name: 'image3.jpg',
        size: 3072000,
        modifiedTime: 1704067200000,
        width: 800,
        height: 600,
        resolution: 480000,
        mimeType: 'image/jpeg',
        isAnimated: false,
      },
    ]

    it('returns correct index when selected image is found', () => {
      const result = getDisplaySelectedIndex(mockImages, '/test/image2.jpg')
      expect(result).toBe(1)
    })

    it('returns 0 when selected image is missing', () => {
      const result = getDisplaySelectedIndex(mockImages, '/test/notfound.jpg')
      expect(result).toBe(0)
    })

    it('returns 0 when selected image path is undefined', () => {
      const result = getDisplaySelectedIndex(mockImages, undefined)
      expect(result).toBe(0)
    })

    it('returns 0 when filtered list is empty', () => {
      const result = getDisplaySelectedIndex([], '/test/image1.jpg')
      expect(result).toBe(0)
    })

    it('returns 0 when both list is empty and path is undefined', () => {
      const result = getDisplaySelectedIndex([], undefined)
      expect(result).toBe(0)
    })

    it('handles first image selection', () => {
      const result = getDisplaySelectedIndex(mockImages, '/test/image1.jpg')
      expect(result).toBe(0)
    })

    it('handles last image selection', () => {
      const result = getDisplaySelectedIndex(mockImages, '/test/image3.jpg')
      expect(result).toBe(2)
    })
  })
})
