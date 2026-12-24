import { describe, it, expect } from 'vitest'
import { PREVIEW_LONG_EDGE, getDisplayUrl, isPreviewToOriginalUpgrade, shouldUseOriginal } from '../../src/utils/display'
import type { ImageItem } from '../../src/types'

function makeImage(overrides: Partial<ImageItem> = {}): ImageItem {
  return {
    path: '/img/photo.jpg',
    name: 'photo.jpg',
    size: 10_000_000,
    modifiedTime: 0,
    width: 6000,
    height: 4000,
    resolution: 24_000_000,
    mimeType: 'image/jpeg',
    isAnimated: false,
    ...overrides,
  }
}

describe('shouldUseOriginal', () => {
  it('uses original for animated images regardless of size', () => {
    expect(shouldUseOriginal(makeImage({ isAnimated: true }), 'fit-screen', 100)).toBe(true)
  })

  it('uses original for SVG (vector scales losslessly, previews are raster)', () => {
    expect(shouldUseOriginal(makeImage({ mimeType: 'image/svg+xml', width: 800, height: 600 }), 'fit-screen', 100)).toBe(true)
  })

  it('uses preview for a large image in fit-screen on a normal stage', () => {
    expect(shouldUseOriginal(makeImage(), 'fit-screen', 100, { width: 1920, height: 1080 })).toBe(false)
  })

  it('uses original when natural dims are small (preview would only transcode)', () => {
    const small = makeImage({ width: 2000, height: 1500 })
    expect(shouldUseOriginal(small, 'fit-screen', 100, { width: 1920, height: 1080 })).toBe(true)
  })

  it('uses original at exactly the boundary size and preview above it', () => {
    const atBoundary = makeImage({ width: PREVIEW_LONG_EDGE, height: 1000 })
    expect(shouldUseOriginal(atBoundary, 'fit-screen', 100, { width: 1920, height: 1080 })).toBe(true)

    const aboveBoundary = makeImage({ width: PREVIEW_LONG_EDGE + 1, height: 1000 })
    expect(shouldUseOriginal(aboveBoundary, 'fit-screen', 100, { width: 1920, height: 1080 })).toBe(false)
  })

  it('uses original for actual size mode', () => {
    expect(shouldUseOriginal(makeImage(), 'actual', 100)).toBe(true)
  })

  it('uses original for custom zoom beyond what the preview carries', () => {
    // 6000px wide at 100% needs 6000px; preview carries only 2560.
    expect(shouldUseOriginal(makeImage(), 'custom', 100)).toBe(true)
  })

  it('keeps preview for custom zoom within what the preview carries', () => {
    // 6000px wide at 30% needs 1800px; preview carries 2560.
    expect(shouldUseOriginal(makeImage(), 'custom', 30)).toBe(false)
  })

  it('uses preview when natural dims are unknown (fast default)', () => {
    const unknown = makeImage({ width: null, height: null, resolution: null })
    expect(shouldUseOriginal(unknown, 'fit-screen', 100, { width: 1920, height: 1080 })).toBe(false)
  })

  it('uses original for extreme-aspect images stretched in fit-width', () => {
    // 1000x20000 panorama: preview long edge is the height, so its width is
    // only 128px — far below a 1920px stage width.
    const pano = makeImage({ width: 1000, height: 20000 })
    expect(shouldUseOriginal(pano, 'fit-width', 100, { width: 1920, height: 1080 })).toBe(true)
  })

  it('keeps preview for ordinary images in fit-width', () => {
    expect(shouldUseOriginal(makeImage(), 'fit-width', 100, { width: 1920, height: 1080 })).toBe(false)
  })

  it('uses original when fit-screen must upscale beyond the preview on huge stages', () => {
    // 5K-wide stage: a 6000x4000 image fits by width at 5120/6000 scale,
    // rendering at 5120px wide — beyond the 2560px preview.
    expect(shouldUseOriginal(makeImage(), 'fit-screen', 100, { width: 5120, height: 2880 })).toBe(true)
  })

  it('uses original for extreme aspect in fit-height', () => {
    const pano = makeImage({ width: 20000, height: 1000 })
    expect(shouldUseOriginal(pano, 'fit-height', 100, { width: 1920, height: 1080 })).toBe(true)
  })
})

describe('getDisplayUrl', () => {
  it('returns a preview URL when the preview is sufficient', () => {
    expect(getDisplayUrl(makeImage({ modifiedTime: 12345 }), 'fit-screen', 100, { width: 1920, height: 1080 })).toBe(
      `pbprev://local/?path=${encodeURIComponent('/img/photo.jpg')}&v=12345&sz=10000000`,
    )
  })

  it('returns an original URL when the original is required', () => {
    expect(getDisplayUrl(makeImage({ modifiedTime: 1234567890 }), 'actual', 100)).toBe(
      `pbimg://local/?path=${encodeURIComponent('/img/photo.jpg')}&v=1234567890&sz=10000000`,
    )
  })
})

describe('isPreviewToOriginalUpgrade', () => {
  const preview = `pbprev://local/?path=${encodeURIComponent('/img/a.jpg')}&v=123`
  const original = `pbimg://local/?path=${encodeURIComponent('/img/a.jpg')}`
  const otherPreview = `pbprev://local/?path=${encodeURIComponent('/img/b.jpg')}&v=123`
  const otherOriginal = `pbimg://local/?path=${encodeURIComponent('/img/b.jpg')}`

  it('detects a same-image preview-to-original upgrade', () => {
    expect(isPreviewToOriginalUpgrade(preview, original)).toBe(true)
  })

  it('is not an upgrade across different images (navigation)', () => {
    expect(isPreviewToOriginalUpgrade(preview, otherOriginal)).toBe(false)
    expect(isPreviewToOriginalUpgrade(otherPreview, original)).toBe(false)
  })

  it('is not an upgrade between two previews or two originals', () => {
    expect(isPreviewToOriginalUpgrade(preview, otherPreview)).toBe(false)
    expect(isPreviewToOriginalUpgrade(original, otherOriginal)).toBe(false)
  })

  it('is not an upgrade going original-to-preview (zooming back out)', () => {
    expect(isPreviewToOriginalUpgrade(original, preview)).toBe(false)
  })
})
