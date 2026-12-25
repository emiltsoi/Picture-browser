/// <reference types="vite/client" />

import type { DirectoryLoadResult, TagIndex } from './types'

declare global {
  interface Window {
    pictureBrowserAPI?: {
      pickDirectory: (defaultPath?: string) => Promise<string | null>
      pickImageFile: (defaultPath?: string) => Promise<string | null>
      loadDirectory: (directoryPath: string) => Promise<DirectoryLoadResult>
      loadMetadata: (paths: string[]) => Promise<Array<{ path: string; size: number; modifiedTime: number; width: number | null; height: number | null; mimeType: string; isAnimated: boolean }>>
      loadDimensions: (paths: string[]) => Promise<Array<{ path: string; width: number | null; height: number | null }>>
      warmPreviews: (items: Array<{ path: string; mtime: number; size: number }>) => Promise<void>
      toggleFullscreen: () => Promise<boolean>
      isFullscreen: () => Promise<boolean>
      setTitleBarTheme?: (color: string, symbolColor: string) => Promise<void>
      getInitialFilePath: () => Promise<string | null>
      getVersion: () => Promise<string>
      getPathForFile: (file: File) => string
      readTagIndex: (directoryPath: string) => Promise<TagIndex | null>
      onFileOpenedFromAssociation: (callback: (filePath: string) => void) => () => void
      onDirectoryChanged: (callback: () => void) => () => void
      onMenuAction: (callback: (action: string) => void) => () => void
    }
  }
}

export {}
