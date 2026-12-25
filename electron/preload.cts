import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { DirectoryLoadResult, ExifMetadata, TagIndex } from './types.js'
import type { RenameResult, TrashResult } from './file-ops.js'

const api = {
  pickDirectory: (defaultPath?: string) => ipcRenderer.invoke('directory:pick', defaultPath) as Promise<string | null>,
  pickImageFile: (defaultPath?: string) => ipcRenderer.invoke('file:pick-image', defaultPath) as Promise<string | null>,
  loadDirectory: (directoryPath: string) =>
    ipcRenderer.invoke('directory:load', directoryPath) as Promise<DirectoryLoadResult>,
  loadMetadata: (paths: string[]) =>
    ipcRenderer.invoke('directory:load-metadata', paths) as Promise<Array<{ path: string; size: number; modifiedTime: number; width: number | null; height: number | null; mimeType: string; isAnimated: boolean }>>,
  warmPreviews: (items: Array<{ path: string; mtime: number; size: number }>) =>
    ipcRenderer.invoke('previews:warm', items) as Promise<void>,
  loadDimensions: (paths: string[]) =>
    ipcRenderer.invoke('directory:load-dimensions', paths) as Promise<Array<{ path: string; width: number | null; height: number | null }>>,
  toggleFullscreen: () => ipcRenderer.invoke('window:toggle-fullscreen') as Promise<boolean>,
  isFullscreen: () => ipcRenderer.invoke('window:is-fullscreen') as Promise<boolean>,
  setTitleBarTheme: (color: string, symbolColor: string) =>
    ipcRenderer.invoke('window:set-titlebar-theme', { color, symbolColor }) as Promise<void>,
  getInitialFilePath: () => ipcRenderer.invoke('file:get-initial-path') as Promise<string | null>,
  getVersion: () => ipcRenderer.invoke('app:get-version') as Promise<string>,
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  readTagIndex: (directoryPath: string) => ipcRenderer.invoke('tags:read-index', directoryPath) as Promise<TagIndex | null>,
  readExif: (filePath: string) => ipcRenderer.invoke('file:read-exif', filePath) as Promise<ExifMetadata | null>,
  copyFilePath: (filePath: string) => ipcRenderer.invoke('file:copy-path', filePath) as Promise<boolean>,
  copyImageToClipboard: (filePath: string) => ipcRenderer.invoke('file:copy-image', filePath) as Promise<boolean>,
  revealInExplorer: (filePath: string) => ipcRenderer.invoke('file:reveal', filePath) as Promise<boolean>,
  renameFile: (filePath: string, nextName: string) =>
    ipcRenderer.invoke('file:rename', filePath, nextName) as Promise<RenameResult>,
  trashFile: (filePath: string) => ipcRenderer.invoke('file:trash', filePath) as Promise<TrashResult>,
  startFileDrag: (filePath: string) => {
    ipcRenderer.send('file:start-drag', filePath)
  },
  setRecentFolders: (folders: string[]) =>
    ipcRenderer.invoke('menu:set-recent-folders', folders) as Promise<void>,
  onOpenRecentFolder: (callback: (folderPath: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, folderPath: string) => callback(folderPath)
    ipcRenderer.on('menu:open-recent-folder', listener)
    return () => ipcRenderer.removeListener('menu:open-recent-folder', listener)
  },
  onFileOpenedFromAssociation: (callback: (filePath: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, filePath: string) => callback(filePath)
    ipcRenderer.on('file:opened-from-association', listener)
    return () => ipcRenderer.removeListener('file:opened-from-association', listener)
  },
  onDirectoryChanged: (callback: () => void) => {
    const listener = () => callback()
    ipcRenderer.on('directory:changed', listener)
    return () => ipcRenderer.removeListener('directory:changed', listener)
  },
  onMenuAction: (callback: (action: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, action: string) => callback(action)
    ipcRenderer.on('menu:action', listener)
    return () => ipcRenderer.removeListener('menu:action', listener)
  },
}

contextBridge.exposeInMainWorld('pictureBrowserAPI', api)
