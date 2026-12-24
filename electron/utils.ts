import path from 'node:path'

// Cache keys hash the file path, and Windows paths are case-insensitive and
// separator-tolerant: the same file reaches the caches under several spellings
// (C:\Photos\A.jpg vs c:\photos\a.jpg, a UNC path vs its mapped drive).
// Normalising on win32 collapses those to one cache entry and one decode.
export function normaliseCachePath(filePath: string): string {
  if (process.platform !== 'win32') {
    return filePath
  }
  return path.resolve(filePath).toLowerCase()
}

// Simple promise pool: at most `limit` invocations of `fn` in flight. High
// concurrency is what hides per-file latency on network shares — with serial
// roundtrips, latency is fixed so throughput only comes from parallelism.
export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const index = next++
      results[index] = await fn(items[index], index)
    }
  }
  const workerCount = Math.min(limit, items.length)
  await Promise.all(Array.from({ length: workerCount }, worker))
  return results
}

export function getMimeType(extension: string) {
  const ext = extension.toLowerCase()
  switch (ext) {
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.png':
      return 'image/png'
    case '.gif':
      return 'image/gif'
    case '.webp':
      return 'image/webp'
    case '.bmp':
      return 'image/bmp'
    case '.svg':
      return 'image/svg+xml'
    case '.tif':
    case '.tiff':
      return 'image/tiff'
    default:
      return 'application/octet-stream'
  }
}
