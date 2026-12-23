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
    it('builds a pbthumb URL with path and content version, no dimensions', () => {
      const url = getThumbnailUrl(image)
      const parsed = new URL(url)
      expect(parsed.protocol).toBe('pbthumb:')
      expect(parsed.searchParams.get('path')).toBe(image.path)
      expect(parsed.searchParams.get('v')).toBe(String(image.modifiedTime))
      // Canonical-sized server-side: dimensions must not appear, so switching
      // thumbnail size in the UI never invalidates caches.
      expect(parsed.searchParams.get('w')).toBeNull()
      expect(parsed.searchParams.get('h')).toBeNull()
    })

    it('changes when the file content version changes', () => {
      expect(getThumbnailUrl({ ...image, modifiedTime: 1 })).not.toBe(getThumbnailUrl(image))
    })
  })
})
