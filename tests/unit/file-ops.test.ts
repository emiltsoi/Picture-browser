import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { renameImageFile, trashImageFile, validateFileName } from '../../electron/file-ops.js'

describe('validateFileName', () => {
  it('accepts normal image filenames', () => {
    expect(validateFileName('photo.jpg')).toBeNull()
    expect(validateFileName('my vacation 2026 (1).png')).toBeNull()
    expect(validateFileName('console.jpg')).toBeNull()
  })

  it('rejects empty and whitespace-only names', () => {
    expect(validateFileName('')).toBeTruthy()
    expect(validateFileName('   ')).toBeTruthy()
  })

  it('rejects dot segments and path separators', () => {
    expect(validateFileName('.')).toBeTruthy()
    expect(validateFileName('..')).toBeTruthy()
    expect(validateFileName('../a.jpg')).toBeTruthy()
    expect(validateFileName('dir/a.jpg')).toBeTruthy()
    expect(validateFileName('dir\\a.jpg')).toBeTruthy()
  })

  it('rejects control characters and Windows-invalid characters', () => {
    expect(validateFileName('bad\x00name.jpg')).toBeTruthy()
    expect(validateFileName('bad\nname.jpg')).toBeTruthy()
    for (const char of ['<', '>', ':', '"', '|', '?', '*']) {
      expect(validateFileName(`bad${char}name.jpg`)).toBeTruthy()
    }
  })

  it('rejects trailing dots or spaces', () => {
    expect(validateFileName('photo.')).toBeTruthy()
    expect(validateFileName('photo ')).toBeTruthy()
  })

  it('rejects Windows reserved device names with or without extensions', () => {
    for (const reserved of ['CON', 'prn', 'AUX', 'nul', 'COM1', 'com9', 'LPT1', 'lpt9']) {
      expect(validateFileName(reserved)).toBeTruthy()
      expect(validateFileName(`${reserved}.jpg`)).toBeTruthy()
      expect(validateFileName(`${reserved}.backup.jpg`)).toBeTruthy()
    }
  })
})

describe('renameImageFile', () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pb-file-ops-'))
  })

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true })
  })

  it('rejects renaming non-image files', async () => {
    const txtPath = path.join(tempDir, 'notes.txt')
    await fs.writeFile(txtPath, 'hello')
    const result = await renameImageFile(txtPath, 'renamed.jpg')
    expect(result.ok).toBe(false)
  })

  it('preserves the original extension when omitted', async () => {
    const original = path.join(tempDir, 'photo.jpg')
    await fs.writeFile(original, 'img')

    const result = await renameImageFile(original, '  sunset  ')
    expect(result).toEqual({
      ok: true,
      newPath: path.join(tempDir, 'sunset.jpg'),
      newName: 'sunset.jpg',
    })
    await expect(fs.access(path.join(tempDir, 'sunset.jpg'))).resolves.toBeUndefined()
    await expect(fs.access(original)).rejects.toThrow()
  })

  it('succeeds when renaming to another supported image extension', async () => {
    const original = path.join(tempDir, 'photo.jpg')
    await fs.writeFile(original, 'img')

    const result = await renameImageFile(original, 'sunset.png')
    expect(result).toEqual({
      ok: true,
      newPath: path.join(tempDir, 'sunset.png'),
      newName: 'sunset.png',
    })
  })

  it('rejects renaming to an unsupported extension', async () => {
    const original = path.join(tempDir, 'photo.jpg')
    await fs.writeFile(original, 'img')

    const result = await renameImageFile(original, 'malware.exe')
    expect(result.ok).toBe(false)
    await expect(fs.access(original)).resolves.toBeUndefined()
  })

  it('rejects empty, dot-segment, invalid, and reserved names', async () => {
    const original = path.join(tempDir, 'photo.jpg')
    await fs.writeFile(original, 'img')

    expect((await renameImageFile(original, '   ')).ok).toBe(false)
    expect((await renameImageFile(original, '..')).ok).toBe(false)
    expect((await renameImageFile(original, '../escape.jpg')).ok).toBe(false)
    expect((await renameImageFile(original, 'CON')).ok).toBe(false)
  })

  it('returns ok without touching disk when target matches source', async () => {
    const original = path.join(tempDir, 'photo.jpg')
    await fs.writeFile(original, 'img')

    const result = await renameImageFile(original, 'photo')
    expect(result).toEqual({
      ok: true,
      newPath: original,
      newName: 'photo.jpg',
    })
  })

  it('refuses to overwrite an existing file', async () => {
    const source = path.join(tempDir, 'a.jpg')
    const target = path.join(tempDir, 'b.jpg')
    await fs.writeFile(source, 'source-content')
    await fs.writeFile(target, 'target-content')

    const result = await renameImageFile(source, 'b.jpg')
    expect(result).toEqual({
      ok: false,
      message: 'A file with that name already exists.',
    })
    expect(await fs.readFile(target, 'utf8')).toBe('target-content')
    expect(await fs.readFile(source, 'utf8')).toBe('source-content')
  })

  it('returns an error when the source file does not exist', async () => {
    const missing = path.join(tempDir, 'missing.jpg')
    const result = await renameImageFile(missing, 'renamed.jpg')
    expect(result.ok).toBe(false)
  })
})

describe('trashImageFile', () => {
  it('calls the injected trash function for image files', async () => {
    const trashFn = vi.fn(async () => undefined)
    const result = await trashImageFile('C:\\Photos\\cat.png', trashFn)
    expect(result).toEqual({ ok: true })
    expect(trashFn).toHaveBeenCalledWith('C:\\Photos\\cat.png')
  })

  it('rejects non-image files without calling trashFn', async () => {
    const trashFn = vi.fn(async () => undefined)
    const result = await trashImageFile('C:\\Photos\\notes.txt', trashFn)
    expect(result.ok).toBe(false)
    expect(trashFn).not.toHaveBeenCalled()
  })

  it('catches and returns errors from trashFn', async () => {
    const trashFn = vi.fn(async () => {
      throw new Error('Permission denied')
    })
    const result = await trashImageFile('C:\\Photos\\cat.png', trashFn)
    expect(result).toEqual({ ok: false, message: 'Permission denied' })
  })
})
