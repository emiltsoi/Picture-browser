import path from 'node:path'

export const SUPPORTED_EXTENSIONS: Set<string> = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.webp',
  '.bmp',
  '.svg',
  '.tif',
  '.tiff',
])

// Extension names without dots, for the open-file dialog filter.
export const IMAGE_PICKER_EXTENSIONS: string[] = [
  'jpg',
  'jpeg',
  'png',
  'gif',
  'webp',
  'bmp',
  'svg',
  'tif',
  'tiff',
]

export function isImageFile(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase()
  return SUPPORTED_EXTENSIONS.has(ext)
}

export function findImageFileInArgs(args: string[]): string | null {
  return args.find((arg) => isImageFile(arg)) ?? null
}
