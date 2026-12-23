export type SortField = 'name' | 'size' | 'resolution' | 'modified'
export type SortDirection = 'asc' | 'desc'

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