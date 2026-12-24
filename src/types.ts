export type SortField = 'name' | 'size' | 'resolution' | 'modified'
export type SortDirection = 'asc' | 'desc'
export type FitMode = 'actual' | 'fit-width' | 'fit-height' | 'fit-screen' | 'custom'

// Discriminated directory-load result: the main process reports WHY a load
// failed, so the UI can show the reason instead of a generic banner.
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

export type SlideshowOrder = 'forward' | 'reverse' | 'shuffle'
export type SlideshowTransition = 'none' | 'crossfade' | 'slide'

export type SlideshowConfig = {
  intervalMs: number
  order: SlideshowOrder
  loop: boolean
  stopAtEnd: boolean
  transition: SlideshowTransition
  transitionMs: number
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
