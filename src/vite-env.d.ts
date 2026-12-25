/// <reference types="vite/client" />

import type { DirectoryLoadResult, TagIndex } from './types'
import type { ExifMetadata } from '../electron/types'
import type { RenameResult, TrashResult } from '../electron/file-ops'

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
      readExif?: (filePath: string) => Promise<ExifMetadata | null>
      copyFilePath?: (filePath: string) => Promise<boolean>
      copyImageToClipboard?: (filePath: string) => Promise<boolean>
      revealInExplorer?: (filePath: string) => Promise<boolean>
      renameFile?: (filePath: string, nextName: string) => Promise<RenameResult>
      trashFile?: (filePath: string) => Promise<TrashResult>
      startFileDrag?: (filePath: string) => void
      setRecentFolders?: (folders: string[]) => Promise<void>
      onOpenRecentFolder?: (callback: (folderPath: string) => void) => () => void
      onFileOpenedFromAssociation: (callback: (filePath: string) => void) => () => void
      onDirectoryChanged: (callback: () => void) => () => void
      onMenuAction: (callback: (action: string) => void) => () => void
    }
  }
}

export {}
