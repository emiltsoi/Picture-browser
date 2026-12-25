import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, net, protocol, shell } from 'electron'
import { promises as fs, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import sharp from 'sharp'
import type { DirectoryLoadResult, TagIndex } from './types.js'
import { IMAGE_PICKER_EXTENSIONS, findImageFileInArgs, isImageFile } from './file-types.js'
import { loadImageDimensions, loadMetadata, scanDirectory } from './scan.js'
import { cleanupThumbnailCache, getThumbnailJpeg, readThumbnailByIdentity } from './thumbnail-cache.js'
import { flushMetadataCache, hasPendingMetadataFlush, initMetadataCache } from './metadata-cache.js'
import { cleanupPreviewCache, getPreviewJpeg, hasPreviewByIdentity, readPreviewByIdentity } from './preview-cache.js'
import { createPreviewWarmer } from './warming.js'
import { DEFAULT_WINDOW_STATE, sanitizeWindowState, type WindowState } from './window-state.js'
import { installApplicationMenu } from './menu.js'
import { createScheduler } from './scheduler.js'
import { createDirectoryWatcher } from './watcher.js'
import { createPbimgHandler, createPbthumbHandler, createPbprevHandler } from './protocols.js'
import { readExifMetadata } from './exif.js'
import { renameImageFile, trashImageFile } from './file-ops.js'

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

// Window-level guards and process-level safety nets. The renderer is a local
// image viewer: nothing it contains may open a new window or navigate the
// stage away, and a stray rejection or dead renderer must leave a trace.
function installWebContentsGuards(win: BrowserWindow) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => {
    event.preventDefault()
  })
  // Reloading recovers a one-off crash, but a renderer that crashes
  // deterministically — a corrupt file it reloads straight back into — would
  // otherwise loop forever. Cap recovery attempts per minute.
  let crashCount = 0
  let crashWindowStart = 0
  win.webContents.on('render-process-gone', (_event, details) => {
    console.error('Renderer process gone:', details.reason)
    if (details.reason === 'clean-exit') {
      return
    }
    const now = Date.now()
    if (now - crashWindowStart > 60_000) {
      crashWindowStart = now
      crashCount = 0
    }
    crashCount++
    if (crashCount <= 3) {
      win.reload()
    } else {
      console.error('Renderer crashed repeatedly; leaving the window for manual reload')
    }
  })
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason)
})
process.on('uncaughtException', (error) => {
  console.error('Uncaught exception:', error)
})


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
    backgroundColor: '#0b0c0e',
    autoHideMenuBar: true,
    ...(process.platform === 'win32'
      ? {
          titleBarStyle: 'hidden' as const,
          titleBarOverlay: {
            color: '#111317',
            symbolColor: '#cbd5e1',
            height: 32,
          },
        }
      : {}),
    webPreferences: {
      preload: path.join(app.getAppPath(), 'dist-electron', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  mainWindow = win
  installWebContentsGuards(win)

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
// Association opens that arrive before the renderer has its listener attached
// are parked here and handed over by the first get-initial-path call, instead
// of being dropped on the floor.
let pendingAssociationPath: string | null = null
let initialPathConsumed = false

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
        if (!initialPathConsumed) {
          pendingAssociationPath = filePath
        }
        mainWindow.webContents.send('file:opened-from-association', filePath)
      }
    }
  })

  if (process.platform === 'darwin') {
    app.on('open-file', (event, filePath) => {
      event.preventDefault()
      if (isImageFile(filePath)) {
        if (app.isReady()) {
          if (mainWindow) {
            if (!initialPathConsumed) {
              pendingAssociationPath = filePath
            }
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
    if (process.platform === 'win32') {
      // Taskbar grouping and notifications key off this; without it Windows
      // groups the window under the generic Electron identity.
      app.setAppUserModelId('com.emil.picturebrowser')
    }
    installApplicationMenu(() => mainWindow)
    // Defer initial cache eviction so startup doesn't compete with first paint.
    const initialCleanupTimer = setTimeout(() => {
      void cleanupThumbnailCache()
      void cleanupPreviewCache()
    }, 30_000)
    initialCleanupTimer.unref?.()
    void initMetadataCache()
    // Caps are enforced periodically; a long browsing session can otherwise
    // push the caches past their budgets with no eviction until restart.
    const cleanupTimer = setInterval(() => {
      void cleanupThumbnailCache()
      void cleanupPreviewCache()
    }, 30 * 60 * 1000)
    cleanupTimer.unref?.()

    if (pendingOpenFilePath) {
      initialFilePath = pendingOpenFilePath
      pendingOpenFilePath = null
    }

    ipcMain.handle('file:get-initial-path', () => {
      initialPathConsumed = true
      const path = pendingAssociationPath ?? initialFilePath
      pendingAssociationPath = null
      initialFilePath = null
      return path || null
    })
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

    // The explicit return-type annotation is the contract: returning the bare
    // array here once compiled cleanly while every renderer-side load failed.
    ipcMain.handle('directory:load', async (_event, directoryPath: string): Promise<DirectoryLoadResult> => {
      if (typeof directoryPath !== 'string') {
        return {
          ok: false as const,
          code: 'scan-failed',
          message: 'Could not read the directory.',
        }
      }
      try {
        const images = await scanDirectory(directoryPath)
        // Arm the watcher only on success: a failed load keeps the user's
        // previous session — and the previous folder is what needs watching.
        directoryWatcher.watch(directoryPath)
        return { ok: true, images }
      } catch (error) {
        // Discriminated result: the renderer needs the reason, not a bare null,
        // to tell "not a directory" from "permission denied" from "gone".
        return {
          ok: false as const,
          code: 'scan-failed',
          message: error instanceof Error ? error.message : 'Could not read the directory.',
        }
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

    ipcMain.handle('file:read-exif', (_event, filePath: unknown) =>
      typeof filePath === 'string' && isImageFile(filePath) ? readExifMetadata(filePath) : null,
    )

    ipcMain.handle('file:copy-path', (_event, filePath: unknown) => {
      if (typeof filePath === 'string' && filePath) {
        clipboard.writeText(filePath)
        return true
      }
      return false
    })

    ipcMain.handle('file:copy-image', async (_event, filePath: unknown) => {
      if (typeof filePath !== 'string' || !isImageFile(filePath)) {
        return false
      }
      // nativeImage.createFromPath ignores EXIF orientation and pastes portrait
      // photos sideways; rotate via sharp first, falling back to nativeImage
      // for formats libvips doesn't load (e.g. BMP).
      try {
        const png = await sharp(filePath).rotate().png().toBuffer()
        if (png.length > 0) {
          const rotated = nativeImage.createFromBuffer(png)
          if (!rotated.isEmpty()) {
            clipboard.writeImage(rotated)
            return true
          }
        }
      } catch (error) {
        if (path.extname(filePath).toLowerCase() !== '.bmp') {
          console.warn('sharp clipboard decode failed, falling back to nativeImage:', filePath, error)
        }
      }
      const image = nativeImage.createFromPath(filePath)
      if (image.isEmpty()) {
        return false
      }
      clipboard.writeImage(image)
      return true
    })

    ipcMain.handle('file:reveal', (_event, filePath: unknown) => {
      if (typeof filePath === 'string' && filePath) {
        shell.showItemInFolder(filePath)
        return true
      }
      return false
    })

    ipcMain.handle('file:rename', (_event, filePath: unknown, nextName: unknown) => {
      if (typeof filePath !== 'string' || typeof nextName !== 'string') {
        return { ok: false as const, message: 'Invalid rename request.' }
      }
      return renameImageFile(filePath, nextName)
    })

    ipcMain.handle('file:trash', (_event, filePath: unknown) => {
      if (typeof filePath !== 'string') {
        return { ok: false as const, message: 'Invalid file path.' }
      }
      return trashImageFile(filePath, (p) => shell.trashItem(p))
    })

    // startDrag must run synchronously from the renderer's dragstart handler.
    ipcMain.on('file:start-drag', (event, filePath: unknown) => {
      if (typeof filePath !== 'string' || !isImageFile(filePath)) {
        return
      }
      let icon = nativeImage.createEmpty()
      try {
        const loaded = nativeImage.createFromPath(filePath)
        if (!loaded.isEmpty()) {
          icon = loaded.resize({ width: 96 })
        }
      } catch {
        icon = nativeImage.createEmpty()
      }
      try {
        event.sender.startDrag({ file: filePath, icon })
      } catch (error) {
        console.error('Failed to start native file drag:', error)
      }
    })

    ipcMain.handle('menu:set-recent-folders', (_event, folders: unknown) => {
      if (!Array.isArray(folders)) {
        return
      }
      const validFolders = folders
        .filter((folder): folder is string => typeof folder === 'string' && folder.length > 0)
        .slice(0, 10)
      installApplicationMenu(() => mainWindow, validFolders)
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

    ipcMain.handle('window:set-titlebar-theme', (_event, payload: unknown) => {
      if (!mainWindow || mainWindow.isDestroyed()) return
      if (typeof payload !== 'object' || payload === null) return
      const { color, symbolColor } = payload as { color?: unknown; symbolColor?: unknown }
      if (typeof color !== 'string' || typeof symbolColor !== 'string') return
      try {
        mainWindow.setTitleBarOverlay?.({ color, symbolColor, height: 32 })
      } catch {
        // Unsupported on non-Windows platforms — ignore silently.
      }
    })

    const protocolDeps = {
      isImageFile,
      fetchOriginalFile: (filePath: string) => net.fetch(pathToFileURL(filePath).href),
      scheduleDecode,
      getThumbnailJpeg,
      getPreviewJpeg,
      readThumbnailByIdentity,
      readPreviewByIdentity,
    }
    protocol.handle('pbimg', createPbimgHandler(protocolDeps))
    protocol.handle('pbthumb', createPbthumbHandler(protocolDeps))
    protocol.handle('pbprev', createPbprevHandler(protocolDeps))

    ipcMain.handle('tags:read-index', async (_event, directoryPath: string) => {
      if (typeof directoryPath !== 'string') {
        return null
      }
      const tagsPath = path.join(directoryPath, '_tags.json')
      try {
        const content = await fs.readFile(tagsPath, 'utf-8')
        const parsed = JSON.parse(content) as unknown
        if (!isTagIndex(parsed)) {
          console.error('Tag index has an unexpected shape; ignoring:', tagsPath)
          return null
        }
        return parsed
      } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') {
          console.error('Failed to read tags index:', error)
        }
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
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

function isTagIndex(value: unknown): value is TagIndex {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const candidate = value as { images?: unknown; curatedTags?: unknown }
  if (typeof candidate.images !== 'object' || candidate.images === null) {
    return false
  }
  for (const entry of Object.values(candidate.images as Record<string, unknown>)) {
    if (typeof entry !== 'object' || entry === null || !Array.isArray((entry as { tags?: unknown }).tags)) {
      return false
    }
  }
  if (candidate.curatedTags !== undefined && !Array.isArray(candidate.curatedTags)) {
    return false
  }
  return true
}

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
