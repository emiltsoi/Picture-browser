// Window bounds persistence. Users expect the window to come back where
// they left it; the state lives in a tiny JSON file in userData, written on
// close. Kept deliberately simple: normal-mode bounds are what we restore
// (a maximized window restores maximized but keeps its pre-maximize bounds
// for when the user un-maximizes).

export interface WindowState {
  width: number
  height: number
  x?: number
  y?: number
  isMaximized?: boolean
}

export const DEFAULT_WINDOW_STATE: WindowState = { width: 1440, height: 960 }

// Validates whatever JSON was on disk into a shape safe to hand to
// BrowserWindow. Corrupt or nonsensical values fall back to defaults —
// a damaged preference file must never prevent the app from opening.
export function sanitizeWindowState(raw: unknown): WindowState {
  if (typeof raw !== 'object' || raw === null) {
    return { ...DEFAULT_WINDOW_STATE }
  }
  const candidate = raw as Record<string, unknown>
  const state: WindowState = { ...DEFAULT_WINDOW_STATE }

  if (typeof candidate.width === 'number' && candidate.width >= 200 && candidate.width < 10000) {
    state.width = Math.round(candidate.width)
  }
  if (typeof candidate.height === 'number' && candidate.height >= 200 && candidate.height < 10000) {
    state.height = Math.round(candidate.height)
  }
  // Positions can legitimately be negative (secondary monitors), so bound
  // loosely rather than clamping to zero.
  if (typeof candidate.x === 'number' && Math.abs(candidate.x) < 10000) {
    state.x = Math.round(candidate.x)
  }
  if (typeof candidate.y === 'number' && Math.abs(candidate.y) < 10000) {
    state.y = Math.round(candidate.y)
  }
  if (candidate.isMaximized === true) {
    state.isMaximized = true
  }
  return state
}
