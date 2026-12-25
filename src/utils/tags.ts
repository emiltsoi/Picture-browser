import type { TagImageEntry } from '../types'

// Tag lookup by image filename. Exact filename keys win; the extensionless
// basename is the fallback because the _tags.json format historically keys
// that way — and for some workflows that's a feature (photo.jpg and
// photo.png as variants of one picture sharing tags). Looking up the exact
// name first means files can also carry their own distinct entries, so both
// interpretations keep working and nothing collides silently.
export function getTagEntry(
  images: Record<string, TagImageEntry> | undefined,
  fileName: string,
): TagImageEntry | undefined {
  if (!images) {
    return undefined
  }
  const exact = images[fileName]
  if (exact) {
    return exact
  }
  const dotIndex = fileName.lastIndexOf('.')
  if (dotIndex > 0) {
    return images[fileName.slice(0, dotIndex)]
  }
  return undefined
}
