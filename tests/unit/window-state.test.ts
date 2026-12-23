import { describe, it, expect } from 'vitest'
import { DEFAULT_WINDOW_STATE, sanitizeWindowState } from '../../electron/window-state'

describe('sanitizeWindowState', () => {
  it('passes through a valid state', () => {
    expect(sanitizeWindowState({ width: 1600, height: 900, x: 100, y: 50, isMaximized: false })).toEqual({
      width: 1600,
      height: 900,
      x: 100,
      y: 50,
    })
  })

  it('falls back to defaults for corrupt input', () => {
    expect(sanitizeWindowState(null)).toEqual(DEFAULT_WINDOW_STATE)
    expect(sanitizeWindowState('junk')).toEqual(DEFAULT_WINDOW_STATE)
    expect(sanitizeWindowState({ width: 'wide' })).toEqual(DEFAULT_WINDOW_STATE)
  })

  it('rejects absurd dimensions but keeps good fields', () => {
    const state = sanitizeWindowState({ width: 5, height: 900, x: 100 })
    expect(state.width).toBe(DEFAULT_WINDOW_STATE.width)
    expect(state.height).toBe(900)
    expect(state.x).toBe(100)
  })

  it('keeps negative positions — secondary monitors live there', () => {
    expect(sanitizeWindowState({ width: 1440, height: 960, x: -1600, y: -100 })).toMatchObject({ x: -1600, y: -100 })
  })

  it('preserves the maximized flag only when true', () => {
    expect(sanitizeWindowState({ width: 1440, height: 960, isMaximized: true }).isMaximized).toBe(true)
    expect(sanitizeWindowState({ width: 1440, height: 960, isMaximized: false }).isMaximized).toBeUndefined()
  })
})
