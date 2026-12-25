import path from 'node:path'
import { app, dialog, Menu, type BrowserWindow, type MenuItemConstructorOptions } from 'electron'

// Native application menu. Most items forward to the renderer as actions
// (the app's state lives there); About is handled here because it only
// needs main-process facts. The menu bar itself is hidden by default
// (autoHideMenuBar) but the menu still provides standard structure, the
// About dialog, and Alt-key access.
//
// Deliberately no accelerators on image-navigation or slideshow keys: the
// renderer owns those bindings, and a menu accelerator would intercept them
// before the renderer ever sees the keypress.
export type MenuAction =
  | 'open-folder'
  | 'open-file'
  | 'refresh-folder'
  | 'toggle-fullscreen'
  | 'toggle-picture-mode'
  | 'toggle-slideshow'
  | 'show-help'

function send(win: BrowserWindow, action: MenuAction) {
  win.webContents.send('menu:action', action)
}

function formatRecentFolderLabel(folderPath: string): string {
  const base = path.basename(folderPath)
  if (!base || base === folderPath) {
    return folderPath
  }
  return `${base} — ${folderPath}`
}

export function installApplicationMenu(getWindow: () => BrowserWindow | null, recentFolders: string[] = []) {
  const forward = (action: MenuAction) => () => {
    const win = getWindow()
    if (win) {
      send(win, action)
    }
  }

  const recentSubmenu: MenuItemConstructorOptions[] =
    recentFolders.length === 0
      ? [{ label: 'No Recent Folders', enabled: false }]
      : recentFolders.slice(0, 10).map((folderPath) => ({
          label: formatRecentFolderLabel(folderPath),
          click: () => {
            const win = getWindow()
            if (win) {
              win.webContents.send('menu:open-recent-folder', folderPath)
            }
          },
        }))

  const template: MenuItemConstructorOptions[] = [
    {
      // Edit roles give the renderer's inputs working Ctrl+C/V/X/A: without
      // them the standard accelerators are dead in a hidden-menu-bar app.
      label: 'Edit',
      submenu: [
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'File',
      submenu: [
        { label: 'Open Folder…', click: forward('open-folder') },
        { label: 'Open Image…', click: forward('open-file') },
        { label: 'Open Recent', submenu: recentSubmenu },
        { type: 'separator' },
        { label: 'Exit', role: 'quit' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Refresh Folder', click: forward('refresh-folder') },
        { type: 'separator' },
        { label: 'Fullscreen', click: forward('toggle-fullscreen') },
        { label: 'Picture Mode', click: forward('toggle-picture-mode') },
        { type: 'separator' },
        { label: 'Play / Pause Slideshow', click: forward('toggle-slideshow') },
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Keyboard Controls', click: forward('show-help') },
        {
          label: 'About Picture Browser',
          click: () => {
            const win = getWindow()
            const options = {
              type: 'info' as const,
              title: 'About Picture Browser',
              message: `Picture Browser v${app.getVersion()}`,
              detail: 'A fast desktop image viewer built with Electron, React, and TypeScript.\n\nCopyright © 2026 Emil Tsoi',
              buttons: ['OK'],
            }
            if (win) {
              void dialog.showMessageBox(win, options)
            } else {
              void dialog.showMessageBox(options)
            }
          },
        },
      ],
    },
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
