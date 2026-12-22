import { describe, it, expect } from 'vitest'
import { SUPPORTED_EXTENSIONS, isImageFile, findImageFileInArgs } from '../../electron/file-types.js'

describe('SUPPORTED_EXTENSIONS', () => {
  it('contains the expected image extensions', () => {
    expect(SUPPORTED_EXTENSIONS).toEqual(
      new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.svg', '.tif', '.tiff'])
    )
  })
})

describe('isImageFile', () => {
  it('returns true for every supported extension', () => {
    for (const ext of SUPPORTED_EXTENSIONS) {
      expect(isImageFile(`photo${ext}`)).toBe(true)
    }
  })

  it('returns true for uppercase and mixed-case extensions', () => {
    expect(isImageFile('photo.JPG')).toBe(true)
    expect(isImageFile('image.PNG')).toBe(true)
    expect(isImageFile('banner.WebP')).toBe(true)
    expect(isImageFile('scan.Tiff')).toBe(true)
  })

  it('returns true for paths with directories', () => {
    expect(isImageFile('C:\\Users\\x\\pic.PNG')).toBe(true)
    expect(isImageFile('/home/user/images/photo.gif')).toBe(true)
    expect(isImageFile('some/dir/nested/file.tiff')).toBe(true)
  })

  it('returns true for files with multiple dots in the name', () => {
    expect(isImageFile('my.photo.2024.jpg')).toBe(true)
  })

  it('returns false for non-image extensions', () => {
    expect(isImageFile('notes.xyz')).toBe(false)
    expect(isImageFile('notes.txt')).toBe(false)
    expect(isImageFile('document.doc')).toBe(false)
    expect(isImageFile('archive.zip')).toBe(false)
  })

  it('returns false for dotfiles (extname of ".jpg" is "")', () => {
    expect(isImageFile('.jpg')).toBe(false)
    expect(isImageFile('.png')).toBe(false)
    expect(isImageFile('/home/user/.webp')).toBe(false)
  })

  it('returns false for files with no extension', () => {
    expect(isImageFile('README')).toBe(false)
    expect(isImageFile('/usr/bin/photo')).toBe(false)
  })
})

describe('findImageFileInArgs', () => {
  it('finds image file in command line args', () => {
    const args = ['/path/to/electron', '/path/to/image.jpg']
    expect(findImageFileInArgs(args)).toBe('/path/to/image.jpg')
  })

  it('finds image file among flags and other args', () => {
    const args = ['electron.exe', '--disable-gpu', 'C:\\Users\\test\\photo.png', '--some-flag']
    expect(findImageFileInArgs(args)).toBe('C:\\Users\\test\\photo.png')
  })

  it('returns the first image file when several are present', () => {
    const args = ['electron.exe', 'first.png', 'second.jpg']
    expect(findImageFileInArgs(args)).toBe('first.png')
  })

  it('returns null when no image file found', () => {
    const args = ['electron.exe', '--help', '--version']
    expect(findImageFileInArgs(args)).toBe(null)
  })

  it('returns null for non-image file extensions', () => {
    const args = ['electron.exe', 'document.pdf', 'archive.zip']
    expect(findImageFileInArgs(args)).toBe(null)
  })

  it('returns null for an empty arg list', () => {
    expect(findImageFileInArgs([])).toBe(null)
  })

  it('handles files with multiple dots in name', () => {
    const args = ['electron.exe', 'my.photo.2024.jpg']
    expect(findImageFileInArgs(args)).toBe('my.photo.2024.jpg')
  })

  it('handles mixed case extensions', () => {
    const args = ['electron.exe', 'PHOTO.JPEG']
    expect(findImageFileInArgs(args)).toBe('PHOTO.JPEG')
  })

  it('handles Windows-style paths', () => {
    const args = ['C:\\Program Files\\app\\electron.exe', 'D:\\Pictures\\vacation.png']
    expect(findImageFileInArgs(args)).toBe('D:\\Pictures\\vacation.png')
  })

  it('handles Unix-style paths', () => {
    const args = ['/usr/bin/electron', '/home/user/images/photo.gif']
    expect(findImageFileInArgs(args)).toBe('/home/user/images/photo.gif')
  })
})
