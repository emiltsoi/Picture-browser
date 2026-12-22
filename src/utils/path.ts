export function getParentDirectory(filePath: string) {
  const normalizedPath = filePath.replace(/\\/g, '/')
  const lastSlashIndex = normalizedPath.lastIndexOf('/')

  if (lastSlashIndex <= 0) {
    return filePath
  }

  const parent = normalizedPath.slice(0, lastSlashIndex)
  return filePath.includes('\\') ? parent.replace(/\//g, '\\') : parent
}
