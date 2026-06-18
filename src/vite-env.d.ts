/// <reference types="vite/client" />

type SortField = 'name' | 'size' | 'resolution' | 'modified'
type SortDirection = 'asc' | 'desc'
type FitMode = 'actual' | 'fit-width' | 'fit-height' | 'fit-screen' | 'custom'

type ImageItem = {
  path: string
  name: string
  size: number
  modifiedTime: number
  width: number | null
  height: number | null
  resolution: number | null
  mimeType: string
  isAnimated: boolean
}

type TagIndex = {
  version: number
  query?: string
  lastScraped?: string
  lastPostId?: number
  totalImages: number
  curatedTags: string[]
  images: Record<string, { tags: string[]; ext: string; sizeKb: number }>
}

declare global {
  interface Window {
    pictureBrowserAPI?: {
      pickDirectory: () => Promise<string | null>
      pickImageFile: () => Promise<string | null>
      loadDirectory: (directoryPath: string, sortField: SortField, sortDirection: SortDirection) => Promise<ImageItem[]>
      directoryExists: (directoryPath: string) => Promise<boolean>
      toggleFullscreen: () => Promise<boolean>
      isFullscreen: () => Promise<boolean>
      toFileUrl: (filePath: string) => Promise<string>
      toDataUrl: (filePath: string) => Promise<string>
      toThumbnailDataUrl: (filePath: string, width: number, height: number) => Promise<string>
      getInitialFilePath: () => Promise<string | null>
      loadDimensions: (filePaths: string[]) => Promise<Array<{ path: string; width: number | null; height: number | null; resolution: number | null }>>
      readTagIndex: (directoryPath: string) => Promise<TagIndex | null>
      onFileOpenedFromAssociation: (callback: (filePath: string) => void) => () => void
      onMenuAction: (callback: (action: string) => void) => () => void
    }
  }
}

export {}
