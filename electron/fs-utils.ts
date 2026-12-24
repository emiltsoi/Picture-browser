import { promises as fs } from 'node:fs'
import crypto from 'node:crypto'

// Write-then-rename so a crash mid-write can never leave a truncated file at
// the final path: the rename is atomic within a volume, so readers see either
// the old content or the new, never a half-written JPEG. The unique tmp name
// keeps concurrent writers for the same target from clobbering each other's
// temp file (thumbnails have no inflight dedup, unlike previews).
export async function writeFileAtomic(filePath: string, data: Buffer | string): Promise<void> {
  const tmpPath = `${filePath}.tmp-${crypto.randomBytes(6).toString('hex')}`
  await fs.writeFile(tmpPath, data)
  try {
    await renameWithRetry(tmpPath, filePath)
  } catch (error) {
    await fs.unlink(tmpPath).catch(() => {})
    throw error
  }
}

// Windows rename over a recently-created target intermittently fails with
// EPERM/EEXIST — antivirus and indexer filter drivers briefly hold the file.
// The failures are transient: a short retry loop rides them out. POSIX
// renames succeed on the first attempt, so this costs nothing there.
async function renameWithRetry(src: string, dest: string, attempts = 5): Promise<void> {
  let lastError: unknown
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      await fs.rename(src, dest)
      return
    } catch (error) {
      lastError = error
      const code = (error as NodeJS.ErrnoException).code
      if (code !== 'EPERM' && code !== 'EEXIST' && code !== 'EBUSY') {
        throw error
      }
      await new Promise((resolve) => setTimeout(resolve, 15 * 2 ** attempt))
    }
  }
  throw lastError
}
