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
})