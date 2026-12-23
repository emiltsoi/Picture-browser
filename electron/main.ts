import { app, BrowserWindow, dialog, ipcMain, net, protocol } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { TagIndex } from './types.js'
import { IMAGE_PICKER_EXTENSIONS, findImageFileInArgs, isImageFile } from './file-types.js'
import { loadImageDimensions, loadMetadata, scanDirectory } from './scan.js'
import { cleanupThumbnailCache, getThumbnailJpeg } from './thumbnail-cache.js'
import { initMetadataCache } from './metadata-cache.js'

let mainWindow: BrowserWindow | null = null

// Custom schemes that stream image bytes straight from disk — avoids base64
// data URLs and per-image IPC roundtrips. Registered before app ready.
protocol.registerSchemesAsPrivileged([
  { scheme: 'pbimg', privileges: { standard: true, secure: true, stream: true } },
  { scheme: 'pbthumb', privileges: { standard: true, secure: true, stream: true } },
])

// Bound thumbnail generation so a large album doesn't spawn unbounded
// nativeImage work when many <img> tags request at once.
const THUMBNAIL_REQUEST_CONCURRENCY = 8
let thumbnailInflight = 0
const thumbnailQueue: Array<() => void> = []

async function withThumbnailSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (thumbnailInflight >= THUMBNAIL_REQUEST_CONCURRENCY) {
    await new Promise<void>((resolve) => thumbnailQueue.push(resolve))
  }
  thumbnailInflight++
  try {
    return await fn()
  } finally {
    thumbnailInflight--
    thumbnailQueue.shift()?.()
  }
}

function pathFromRequest(request: Request): string {
  return new URL(request.url).searchParams.get('path') ?? ''
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#111111',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(app.getAppPath(), 'dist-electron', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  const devServerUrl = process.env.VITE_DEV_SERVER_URL

  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl)
  } else {
    void mainWindow.loadFile(path.join(app.getAppPath(), 'dist', 'index.html'))
  }
}

const gotTheLock = app.requestSingleInstanceLock()

let initialFilePath: string | null = null
let pendingOpenFilePath: string | null = null

if (!gotTheLock) {
  app.quit()
} else {
  app.on('second-instance', (_event, commandLine) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore()
      }
      mainWindow.focus()

      const filePath = findImageFileInArgs(commandLine)

      if (filePath) {
        mainWindow.webContents.send('file:opened-from-association', filePath)
      }
    }
  })
}

if (process.platform === 'darwin') {
  app.on('open-file', (event, filePath) => {
    event.preventDefault()
    if (isImageFile(filePath)) {
      if (app.isReady()) {
        if (mainWindow) {
          mainWindow.webContents.send('file:opened-from-association', filePath)
        }
      } else {
        pendingOpenFilePath = filePath
      }
    }
  })
}

initialFilePath = findImageFileInArgs(process.argv)

app.whenReady().then(() => {
  void cleanupThumbnailCache()
  void initMetadataCache()

  if (pendingOpenFilePath) {
    initialFilePath = pendingOpenFilePath
    pendingOpenFilePath = null
  }

  ipcMain.handle('file:get-initial-path', () => initialFilePath || null)

  ipcMain.handle('directory:pick', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory'],
    })

    if (result.canceled || result.filePaths.length === 0) {
      return null
    }

    return result.filePaths[0]
  })

  ipcMain.handle('file:pick-image', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [
        {
          name: 'Images',
          extensions: IMAGE_PICKER_EXTENSIONS,
        },
      ],
    })

    if (result.canceled || result.filePaths.length === 0) {
      return null
    }

    return result.filePaths[0]
  })

  ipcMain.handle('directory:load', async (_event, directoryPath: string) => {
    try {
      return await scanDirectory(directoryPath)
    } catch {
      return null
    }
  })

  ipcMain.handle('directory:load-metadata', (_event, paths: string[]) => {
    if (!Array.isArray(paths)) {
      return []
    }
    return loadMetadata(paths.filter((p) => typeof p === 'string' && isImageFile(p)))
  })

  ipcMain.handle('directory:load-dimensions', (_event, paths: string[]) => {
    if (!Array.isArray(paths)) {
      return []
    }
    return loadImageDimensions(paths.filter((p) => typeof p === 'string' && isImageFile(p)))
  })

  ipcMain.handle('window:toggle-fullscreen', () => {
    if (!mainWindow) {
      return false
    }

    const nextValue = !mainWindow.isFullScreen()
    mainWindow.setFullScreen(nextValue)
    return nextValue
  })

  ipcMain.handle('window:is-fullscreen', () => {
    return mainWindow?.isFullScreen() ?? false
  })

  // Full-size image: pbimg://local/?path=<encoded absolute path>
  protocol.handle('pbimg', async (request) => {
    const filePath = pathFromRequest(request)
    if (!filePath || !isImageFile(filePath)) {
      return new Response('Not found', { status: 404 })
    }

    try {
      return await net.fetch(pathToFileURL(filePath).href)
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })

  // Thumbnail: pbthumb://local/?path=<encoded>&w=<px>&h=<px>
  protocol.handle('pbthumb', async (request) => {
    const url = new URL(request.url)
    const filePath = url.searchParams.get('path') ?? ''
    const width = Number(url.searchParams.get('w')) || 96
    const height = Number(url.searchParams.get('h')) || 72

    if (!filePath || !isImageFile(filePath)) {
      return new Response('Not found', { status: 404 })
    }

    try {
      const jpeg = await withThumbnailSlot(() => getThumbnailJpeg(filePath, width, height))
      return new Response(new Uint8Array(jpeg), { headers: { 'content-type': 'image/jpeg' } })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })

  ipcMain.handle('tags:read-index', async (_event, directoryPath: string) => {
    try {
      const tagsPath = path.join(directoryPath, '_tags.json')
      const exists = await fs.access(tagsPath).then(() => true).catch(() => false)
      if (!exists) {
        return null
      }
      const content = await fs.readFile(tagsPath, 'utf-8')
      return JSON.parse(content) as TagIndex
    } catch (error) {
      console.error('Failed to read tags index:', error)
      return null
    }
  })

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
