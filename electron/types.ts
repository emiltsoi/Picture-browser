export type SortField = 'name' | 'size' | 'resolution' | 'modified'
export type SortDirection = 'asc' | 'desc'

// The IPC contract for directory:load. Both sides of the boundary must speak
// this shape — returning the bare images array here once made every load
// fail in the renderer while typecheck stayed silent, because the handler's
// return type was implicit. Keep the annotation on the handler.
export type DirectoryLoadResult =
  | { ok: true; images: ImageItem[] }
  | { ok: false; code: string; message: string }

export type ImageItem = {
  path: string
  name: string
  size: number
  modifiedTime: number
  width: number | null
  height: number | null
  resolution: number | null
  mimeType: string
  isAnimated: boolean
  metadataPending?: boolean
}

export type TagIndex = {
  version: number
  query?: string
  lastScraped?: string
  lastPostId?: number
  totalImages: number
  curatedTags: string[]
  images: Record<string, TagImageEntry>
}

export type TagImageEntry = {
  tags: string[]
  ext: string
  sizeKb: number
}