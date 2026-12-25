import { describe, it, expect } from 'vitest'
import { getTagEntry } from '../../src/utils/tags'

const images = {
  // Legacy extensionless key — shared by variants of the same picture.
  'photo': { tags: ['shared'], ext: '.jpg', sizeKb: 100 },
  // Exact filename key — a file with its own distinct entry.
  'portrait.jpg': { tags: ['distinct'], ext: '.jpg', sizeKb: 100 },
  'portrait': { tags: ['fallback-should-not-win'], ext: '.jpg', sizeKb: 100 },
}

describe('getTagEntry', () => {
  it('finds entries by exact filename first', () => {
    expect(getTagEntry(images, 'portrait.jpg')?.tags).toEqual(['distinct'])
  })

  it('falls back to the extensionless basename', () => {
    expect(getTagEntry(images, 'photo.jpg')?.tags).toEqual(['shared'])
    expect(getTagEntry(images, 'photo.png')?.tags).toEqual(['shared'])
  })

  it('exact match beats the extensionless fallback when both exist', () => {
    // portrait.jpg must not inherit the 'portrait' entry — that is the
    // collision this helper exists to prevent.
    expect(getTagEntry(images, 'portrait.jpg')?.tags).not.toEqual(['fallback-should-not-win'])
  })

  it('returns undefined for unknown files and missing indexes', () => {
    expect(getTagEntry(images, 'missing.jpg')).toBeUndefined()
    expect(getTagEntry(undefined, 'photo.jpg')).toBeUndefined()
  })

  it('does not strip dotfiles to an empty key', () => {
    const withEmpty = { '': { tags: ['wrong'], ext: '', sizeKb: 1 } }
    expect(getTagEntry(withEmpty, '.hidden')).toBeUndefined()
    expect(getTagEntry(images, 'photo')).toEqual(images.photo)
  })
})
