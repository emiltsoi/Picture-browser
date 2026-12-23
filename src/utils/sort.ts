import type { SortField, SortDirection, ImageItem } from '../types'

// Hoisted single collator: String.prototype.localeCompare with options builds
// a fresh collator internally on every call — measured 21x slower than reusing
// one (4.3ms vs 0.2ms per 1000-item sort), with identical semantics. During
// scan streaming every batch re-sorts, so this turns real churn into noise.
const nameCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

export function compareValues(a: ImageItem, b: ImageItem, field: SortField) {
  if (field === 'name') {
    return nameCollator.compare(a.name, b.name)
  }

  if (field === 'size') {
    return a.size - b.size
  }

  if (field === 'modified') {
    return a.modifiedTime - b.modifiedTime
  }

  if (a.resolution === null && b.resolution === null) {
    return 0
  }
  if (a.resolution === null) {
    return -1
  }
  if (b.resolution === null) {
    return 1
  }
  return a.resolution - b.resolution
}

export function sortImages(images: ImageItem[], field: SortField, direction: SortDirection) {
  const sorted = [...images].sort((a, b) => compareValues(a, b, field))
  return direction === 'asc' ? sorted : sorted.reverse()
}
