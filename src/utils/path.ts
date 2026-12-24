export function getParentDirectory(filePath: string) {
  const normalizedPath = filePath.replace(/\\/g, '/')
  const lastSlashIndex = normalizedPath.lastIndexOf('/')

  if (lastSlashIndex < 0) {
    // No separator at all — a bare filename; nothing knowable about its parent.
    return filePath
  }

  if (lastSlashIndex === 0) {
    // A file at the filesystem root — the root itself is the parent.
    return filePath.includes('\\') ? '\\' : '/'
  }

  const parent = normalizedPath.slice(0, lastSlashIndex)
  // Drive letters are the trap: 'C:' without a trailing slash is not the
  // drive root — Windows resolves it drive-RELATIVE, to whatever the current
  // directory on that drive happens to be. The root needs the slash.
  const rooted = /^[A-Za-z]:$/.test(parent) ? `${parent}/` : parent
  return filePath.includes('\\') ? rooted.replace(/\//g, '\\') : rooted
}
