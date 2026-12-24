import { app, BrowserWindow, dialog, ipcMain, net, protocol } from 'electron'
import { promises as fs, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { TagIndex } from './types.js'
import { IMAGE_PICKER_EXTENSIONS, findImageFileInArgs, isImageFile } from './file-types.js'
import { loadImageDimensions, loadMetadata, scanDirectory } from './scan.js'
import { cleanupThumbnailCache, getThumbnailJpeg, readThumbnailByIdentity } from './thumbnail-cache.js'
import { flushMetadataCache, hasPendingMetadataFlush, initMetadataCache } from './metadata-cache.js'
import { cleanupPreviewCache, getPreviewJpeg, hasPreviewByIdentity, readPreviewByIdentity, readValidPreview } from './preview-cache.js'
import { createPreviewWarmer } from './warming.js'
import { DEFAULT_WINDOW_STATE, sanitizeWindowState, type WindowState } from './window-state.js'
import { installApplicationMenu } from './menu.js'
import { createScheduler } from './scheduler.js'
import { createDirectoryWatcher } from './watcher.js'
import { createPbimgHandler, createPbthumbHandler, createPbprevHandler } from './protocols.js'

let mainWindow: BrowserWindow | null = null

// Filesystem watching: disk changes in the loaded folder push a single
// debounced event, and the renderer reloads (same-folder reload — content
// stays put, selection preserved). Best-effort by design; see watcher.ts.
const directoryWatcher = createDirectoryWatcher(() => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('directory:changed')
  }
})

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


function getWindowStatePath(): string {
  return path.join(app.getPath('userData'), 'window-state.json')
}

function readWindowState(): WindowState {
  try {
    return sanitizeWindowState(JSON.parse(readFileSync(getWindowStatePath(), 'utf8')))
  } catch {
    return { ...DEFAULT_WINDOW_STATE }
  }
}

function createWindow() {
  const windowState = readWindowState()
  const win = new BrowserWindow({
    width: windowState.width,
    height: windowState.height,
    ...(windowState.x !== undefined && windowState.y !== undefined
      ? { x: windowState.x, y: windowState.y }
      : {}),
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
  mainWindow = win

  if (windowState.isMaximized) {
    win.maximize()
  }

  // Bounds persist on close: users expect the window back where they left
  // it. getNormalBounds is exactly right here — it reports the restored
  // geometry even when the window is maximized.
  win.on('close', () => {
    const bounds = win.getNormalBounds()
    const state: WindowState = {
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      isMaximized: win.isMaximized(),
    }
    // Synchronous on purpose: window-all-closed quits the app immediately
    // after this handler, and an async write never completes before exit.
    try {
      writeFileSync(getWindowStatePath(), JSON.stringify(state))
    } catch {
      // A failed preference write must never prevent the app from closing.
    }
  })

  win.on('closed', () => {
    // Identity check, not unconditional: if a replacement window was created
    // while this one was still open (the macOS activate flow), nulling the
    // pointer would drop the reference to the LIVE window — and every menu
    // action, fullscreen toggle, and file-association send silently dies.
    if (mainWindow === win) {
      mainWindow = null
    }
  })

  const devServerUrl = process.env.VITE_DEV_SERVER_URL

  if (devServerUrl) {
    void win.loadURL(devServerUrl)
  } else {
    void win.loadFile(path.join(app.getAppPath(), 'dist', 'index.html'))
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
  installApplicationMenu(() => mainWindow)
  void cleanupThumbnailCache()
  void cleanupPreviewCache()
  void initMetadataCache()

  if (pendingOpenFilePath) {
    initialFilePath = pendingOpenFilePath
    pendingOpenFilePath = null
  }

  ipcMain.handle('file:get-initial-path', () => initialFilePath || null)
  ipcMain.handle('app:get-version', () => app.getVersion())

  ipcMain.handle('directory:pick', async (_event, defaultPath?: unknown) => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory'],
      // Start where the user already is — re-drilling down from scratch
      // every time is the kind of friction people remember.
      ...(typeof defaultPath === 'string' && defaultPath ? { defaultPath } : {}),
    })

    if (result.canceled || result.filePaths.length === 0) {
      return null
    }

    return result.filePaths[0]
  })

  ipcMain.handle('file:pick-image', async (_event, defaultPath?: unknown) => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      ...(typeof defaultPath === 'string' && defaultPath ? { defaultPath } : {}),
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
      const images = await scanDirectory(directoryPath)
      // Arm the watcher only on success: a failed load keeps the user's
      // previous session — and the previous folder is what needs watching.
      directoryWatcher.watch(directoryPath)
      return images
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

  const previewWarmer = createPreviewWarmer({ hasPreviewByIdentity, scheduleDecode, getPreviewJpeg })
  ipcMain.handle('previews:warm', (_event, items: unknown) => {
    if (!Array.isArray(items)) {
      return
    }
    // Defensive shape check: this rides the IPC boundary.
    const valid = items.filter(
      (item): item is { path: string; mtime: number; size: number } =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as { path?: unknown }).path === 'string' &&
        typeof (item as { mtime?: unknown }).mtime === 'number' &&
        typeof (item as { size?: unknown }).size === 'number' &&
        isImageFile((item as { path: string }).path),
    )
    previewWarmer.warm(valid)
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

  const protocolDeps = {
    isImageFile,
    fetchOriginalFile: (filePath: string) => net.fetch(pathToFileURL(filePath).href),
    scheduleDecode,
    getThumbnailJpeg,
    getPreviewJpeg,
    readValidPreview,
    readThumbnailByIdentity,
    readPreviewByIdentity,
  }
  protocol.handle('pbimg', createPbimgHandler(protocolDeps))
  protocol.handle('pbthumb', createPbthumbHandler(protocolDeps))
  protocol.handle('pbprev', createPbprevHandler(protocolDeps))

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

// The debounced cache flush is unref'd by design, so quit would otherwise
// discard everything written in the last couple of seconds. Intercept quit
// exactly once — a failed flush must not trap the user in a quit loop.
let quitFlushAttempted = false
app.on('before-quit', (event) => {
  directoryWatcher.unwatch()
  if (quitFlushAttempted || !hasPendingMetadataFlush()) {
    return
  }
  quitFlushAttempted = true
  event.preventDefault()
  void flushMetadataCache().finally(() => app.quit())
})
