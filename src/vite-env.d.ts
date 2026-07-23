/// <reference types="vite/client" />

import type { SortField, SortDirection, FitMode, ImageItem, TagIndex } from './types'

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
      toThumbnailDataUrl: (filePath: string, width: number, height: number) => Promise<string>
      getInitialFilePath: () => Promise<string | null>
      readTagIndex: (directoryPath: string) => Promise<TagIndex | null>
      onFileOpenedFromAssociation: (callback: (filePath: string) => void) => () => void
      onMenuAction: (callback: (action: string) => void) => () => void
    }
  }
}

export {}
