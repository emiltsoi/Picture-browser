import { app, BrowserWindow, dialog, ipcMain, net, protocol } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { TagIndex } from './types.js'
import { IMAGE_PICKER_EXTENSIONS, findImageFileInArgs, isImageFile } from './file-types.js'
import { loadImageDimensions, loadMetadata, scanDirectory } from './scan.js'
import { cleanupThumbnailCache, getThumbnailJpeg } from './thumbnail-cache.js'
import { initMetadataCache } from './metadata-cache.js'
import { cleanupPreviewCache, getPreviewJpeg } from './preview-cache.js'
import { createScheduler, TIER_INTERACTIVE, TIER_VISIBLE, TIER_BACKGROUND } from './scheduler.js'

let mainWindow: BrowserWindow | null = null

// Custom schemes that stream image bytes straight from disk — avoids base64
// data URLs and per-image IPC roundtrips. Registered before app ready.
const schemePrivileges = { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true }
protocol.registerSchemesAsPrivileged([
  { scheme: 'pbimg', privileges: schemePrivileges },
  { scheme: 'pbthumb', privileges: schemePrivileges },
  { scheme: 'pbprev', privileges: schemePrivileges },
])

// All heavy decode work funnels through one priority-aware scheduler so the
// image the user is looking at never waits behind background thumbnail churn.
const scheduleDecode = createScheduler()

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
  void cleanupPreviewCache()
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
  // This is a deliberate pass-through proxy of file:// — not redundant: in
  // dev the renderer runs on http://localhost, which may not embed file://
  // subresources, and custom schemes give uniform caching/referrer behavior
  // across dev and production. pbthumb/pbprev build on the same foundation.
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

  // Thumbnail: pbthumb://local/?path=<encoded>&v=<mtime>. Canonical-sized in
  // the cache; the renderer scales with CSS.
  protocol.handle('pbthumb', async (request) => {
    const url = new URL(request.url)
    const filePath = url.searchParams.get('path') ?? ''

    if (!filePath || !isImageFile(filePath)) {
      return new Response('Not found', { status: 404 })
    }

    try {
      const jpeg = await scheduleDecode(TIER_VISIBLE, () => getThumbnailJpeg(filePath))
      // Versioned URLs (see pbprev) make immutable caching safe here too.
      return new Response(new Uint8Array(jpeg), {
        headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable' },
      })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })

  // Screen-size preview: pbprev://local/?path=<encoded>. Falls back to the
  // original bytes when no preview can be produced (undecodable formats), so
  // the renderer always gets something displayable from this scheme.
  // bg=1 marks speculative prefetch traffic: it yields to interactive work.
  protocol.handle('pbprev', async (request) => {
    const url = new URL(request.url)
    const filePath = url.searchParams.get('path') ?? ''
    if (!filePath || !isImageFile(filePath)) {
      return new Response('Not found', { status: 404 })
    }

    // bg=2 marks idle-time warming: speculative work that yields to everything.
    // Neighbor prefetch deliberately uses the unmarked interactive URL — it is
    // byte-identical to the display URL so a completed prefetch is a memory
    // cache hit at arrival, and FIFO ordering already protects the image the
    // user is waiting on (requested before any prefetch).
    const isWarm = url.searchParams.get('bg') === '2'
    const jpeg = await scheduleDecode(isWarm ? TIER_BACKGROUND : TIER_INTERACTIVE, () => getPreviewJpeg(filePath))
    if (jpeg) {
      // immutable is safe because the URL carries the file's mtime as a
      // version param: overwritten content means a new URL, never a stale hit.
      // Warming responses are no-store: their only purpose is triggering the
      // server-side generation, and caching ~800KB per file in Chromium's HTTP
      // cache as well would double storage and churn out the useful entries.
      const cacheControl = isWarm ? 'no-store' : 'public, max-age=31536000, immutable'
      return new Response(new Uint8Array(jpeg), {
        headers: { 'content-type': 'image/jpeg', 'cache-control': cacheControl },
      })
    }

    try {
      return await net.fetch(pathToFileURL(filePath).href)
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
