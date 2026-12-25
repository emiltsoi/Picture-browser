import { promises as fs } from 'node:fs'
import path from 'node:path'
import { isImageFile } from './file-types.js'

export type RenameResult =
  | { ok: true; newPath: string; newName: string }
  | { ok: false; message: string }

export type TrashResult =
  | { ok: true }
  | { ok: false; message: string }

const WINDOWS_INVALID_CHARS = /[<>:"|?*]/
const WINDOWS_RESERVED_NAME = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\..*)?$/i

function hasControlCharacters(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    if (value.charCodeAt(i) <= 0x1f) {
      return true
    }
  }
  return false
}

export function validateFileName(rawName: string): string | null {
  if (rawName.trim().length === 0) {
    return 'File name cannot be empty.'
  }
  if (rawName === '.' || rawName === '..') {
    return 'Invalid file name.'
  }
  if (rawName.includes('/') || rawName.includes('\\')) {
    return 'File name cannot contain path separators.'
  }
  if (hasControlCharacters(rawName)) {
    return 'File name contains invalid control characters.'
  }
  if (WINDOWS_INVALID_CHARS.test(rawName)) {
    return 'File name contains invalid characters.'
  }
  if (/[.\s]$/.test(rawName)) {
    return 'File name cannot end with a dot or space.'
  }
  if (WINDOWS_RESERVED_NAME.test(rawName)) {
    return 'File name is reserved by the operating system.'
  }
  return null
}

export async function renameImageFile(filePath: string, nextName: string): Promise<RenameResult> {
  if (!isImageFile(filePath)) {
    return { ok: false, message: 'Only supported image files can be renamed.' }
  }

  const trimmed = nextName.trim()
  if (trimmed.length === 0) {
    return { ok: false, message: 'File name cannot be empty.' }
  }
  if (trimmed === '.' || trimmed === '..') {
    return { ok: false, message: 'Invalid file name.' }
  }

  const originalExt = path.extname(filePath)
  const finalName = path.extname(trimmed) ? trimmed : `${trimmed}${originalExt}`

  const validationError = validateFileName(finalName)
  if (validationError) {
    return { ok: false, message: validationError }
  }
  if (!isImageFile(finalName)) {
    return { ok: false, message: 'File name must keep a supported image extension.' }
  }

  const targetPath = path.join(path.dirname(filePath), finalName)
  if (targetPath === filePath) {
    return { ok: true, newPath: filePath, newName: finalName }
  }

  if (filePath.toLowerCase() !== targetPath.toLowerCase()) {
    try {
      await fs.access(targetPath)
      return { ok: false, message: 'A file with that name already exists.' }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code
      if (code !== 'ENOENT') {
        return {
          ok: false,
          message: error instanceof Error ? error.message : 'Could not verify the target file name.',
        }
      }
    }
  }

  try {
    await fs.rename(filePath, targetPath)
    return { ok: true, newPath: targetPath, newName: finalName }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Could not rename the file.',
    }
  }
}

export async function trashImageFile(
  filePath: string,
  trashFn: (p: string) => Promise<void>,
): Promise<TrashResult> {
  if (!isImageFile(filePath)) {
    return { ok: false, message: 'Only supported image files can be moved to the trash.' }
  }
  try {
    await trashFn(filePath)
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Could not move the file to the trash.',
    }
  }
}
