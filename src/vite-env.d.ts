/// <reference types="vite/client" />

import type { ImageItem, TagIndex } from './types'

declare global {
  interface Window {
    pictureBrowserAPI?: {
      pickDirectory: () => Promise<string | null>
      pickImageFile: () => Promise<string | null>
      loadDirectory: (directoryPath: string) => Promise<ImageItem[] | null>
      loadMetadata: (paths: string[]) => Promise<Array<{ path: string; size: number; modifiedTime: number; width: number | null; height: number | null }>>
      loadDimensions: (paths: string[]) => Promise<Array<{ path: string; width: number | null; height: number | null }>>
      toggleFullscreen: () => Promise<boolean>
      isFullscreen: () => Promise<boolean>
      getInitialFilePath: () => Promise<string | null>
      readTagIndex: (directoryPath: string) => Promise<TagIndex | null>
      onFileOpenedFromAssociation: (callback: (filePath: string) => void) => () => void
    }
  }
}

export {}
