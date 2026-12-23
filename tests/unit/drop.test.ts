import { describe, it, expect } from 'vitest'
import { classifyDroppedPath, isImageFileName } from '../../src/utils/drop'

describe('isImageFileName', () => {
  it('recognizes supported extensions case-insensitively', () => {
    expect(isImageFileName('/photos/a.jpg')).toBe(true)
    expect(isImageFileName('/photos/b.JPEG')).toBe(true)
    expect(isImageFileName('C:\\photos\\c.PNG')).toBe(true)
    expect(isImageFileName('/photos/d.tiff')).toBe(true)
  })

  it('rejects non-images and extensionless paths', () => {
    expect(isImageFileName('/photos/readme.txt')).toBe(false)
    expect(isImageFileName('/photos/vacation')).toBe(false)
    expect(isImageFileName('/photos/archive.zip')).toBe(false)
  })
})

describe('classifyDroppedPath', () => {
  it('opens an image file via its parent folder with the file preferred', () => {
    expect(classifyDroppedPath('C:\\photos\\cat.jpg')).toEqual({
      directory: 'C:\\photos',
      preferredFile: 'C:\\photos\\cat.jpg',
    })
  })

  it('handles forward-slash image paths', () => {
    expect(classifyDroppedPath('//NAS/share/photos/cat.png')).toEqual({
      directory: '//NAS/share/photos',
      preferredFile: '//NAS/share/photos/cat.png',
    })
  })

  it('treats folders as direct scan targets', () => {
    expect(classifyDroppedPath('C:\\photos')).toEqual({
      directory: 'C:\\photos',
    })
    expect(classifyDroppedPath('\\\\NAS\\share\\albums')).toEqual({
      directory: '\\\\NAS\\share\\albums',
    })
  })

  it('treats non-image files as scan targets (they fail gracefully in the scan)', () => {
    expect(classifyDroppedPath('C:\\docs\\readme.txt')).toEqual({
      directory: 'C:\\docs\\readme.txt',
    })
  })
})
