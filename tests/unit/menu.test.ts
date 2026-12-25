import { describe, it, expect, vi, beforeEach } from 'vitest'

const builtTemplates: Array<unknown> = []

vi.mock('electron', () => ({
  app: { getVersion: () => '1.4.4-test' },
  dialog: { showMessageBox: vi.fn(async () => ({ response: 0 })) },
  Menu: {
    buildFromTemplate: vi.fn((template: unknown) => {
      builtTemplates.push(template)
      return { template }
    }),
    setApplicationMenu: vi.fn(),
  },
}))

import { installApplicationMenu } from '../../electron/menu.js'

describe('installApplicationMenu', () => {
  beforeEach(() => {
    builtTemplates.length = 0
  })

  it('offers an Edit submenu with the standard roles so Ctrl+C/V/X/A work', () => {
    installApplicationMenu(() => null)
    const template = builtTemplates[0] as Array<{ label: string; submenu?: Array<{ role?: string }> }>
    const edit = template.find((item) => item.label === 'Edit')
    expect(edit).toBeTruthy()
    const roles = (edit?.submenu ?? []).map((item) => item.role)
    expect(roles).toEqual(['cut', 'copy', 'paste', 'selectAll'])
  })

  it('keeps File, View and Help', () => {
    installApplicationMenu(() => null)
    const template = builtTemplates[0] as Array<{ label: string }>
    expect(template.map((item) => item.label)).toEqual(['Edit', 'File', 'View', 'Help'])
  })

  it('shows a disabled placeholder in Open Recent when there are no recent folders', () => {
    installApplicationMenu(() => null)
    const template = builtTemplates[0] as Array<{
      label: string
      submenu?: Array<{ label?: string; type?: string; enabled?: boolean; submenu?: Array<{ label?: string; enabled?: boolean }> }>
    }>
    const file = template.find((item) => item.label === 'File')
    const labels = (file?.submenu ?? []).map((item) => item.label ?? item.type)
    expect(labels).toEqual(['Open Folder…', 'Open Image…', 'Open Recent', 'separator', 'Exit'])
    const openRecent = file?.submenu?.find((item) => item.label === 'Open Recent')
    expect(openRecent?.submenu).toEqual([{ label: 'No Recent Folders', enabled: false }])
  })

  it('lists up to 10 recent folders and sends menu:open-recent-folder when clicked', () => {
    const send = vi.fn()
    const win = { webContents: { send } } as unknown as Parameters<typeof installApplicationMenu>[0] extends () => infer R ? Exclude<R, null> : never
    const folders = Array.from({ length: 12 }, (_, i) => `/photos/trip-${i + 1}`)
    installApplicationMenu(() => win, folders)
    const template = builtTemplates[0] as Array<{
      label: string
      submenu?: Array<{
        label?: string
        submenu?: Array<{ label?: string; click?: () => void }>
      }>
    }>
    const file = template.find((item) => item.label === 'File')
    const openRecent = file?.submenu?.find((item) => item.label === 'Open Recent')
    expect(openRecent?.submenu).toHaveLength(10)
    expect(openRecent?.submenu?.[0]?.label).toContain('trip-1')
    openRecent?.submenu?.[0]?.click?.()
    expect(send).toHaveBeenCalledWith('menu:open-recent-folder', '/photos/trip-1')
  })
})