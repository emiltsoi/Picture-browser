import { describe, it, expect } from 'vitest'
import { getImageFileUrl, getThumbnailUrl } from '../../src/utils/urls'
import type { ImageItem } from '../../src/types'

const image: ImageItem = {
  path: 'C:\\photos\\summer\\beach day.jpg',
  name: 'beach day.jpg',
  size: 1024,
  modifiedTime: 1704067200000,
  width: 100,
  height: 50,
  resolution: 5000,
  mimeType: 'image/jpeg',
  isAnimated: false,
}

describe('urls', () => {
  describe('getImageFileUrl', () => {
    it('builds a pbimg URL with an encoded path query param', () => {
      const url = getImageFileUrl(image.path)
      expect(url.startsWith('pbimg://local/?path=')).toBe(true)
      expect(decodeURIComponent(url.split('?path=')[1])).toBe(image.path)
    })

    it('encodes special characters', () => {
      const url = getImageFileUrl('C:\\a\\b&c?.png')
      expect(url).not.toContain('&c?')
      expect(decodeURIComponent(url.split('?path=')[1])).toBe('C:\\a\\b&c?.png')
    })
  })

  describe('getThumbnailUrl', () => {
    it('builds a pbthumb URL with path and dimensions', () => {
      const url = getThumbnailUrl(image, 96, 72)
      const parsed = new URL(url)
      expect(parsed.protocol).toBe('pbthumb:')
      expect(parsed.searchParams.get('path')).toBe(image.path)
      expect(parsed.searchParams.get('w')).toBe('96')
      expect(parsed.searchParams.get('h')).toBe('72')
    })

    it('changes when thumbnail dimensions change', () => {
      expect(getThumbnailUrl(image, 96, 72)).not.toBe(getThumbnailUrl(image, 128, 96))
    })
  })
})
