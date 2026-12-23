import { describe, it, expect } from 'vitest'
import { getEscapeAction } from '../../src/utils/escape'

describe('getEscapeAction', () => {
  const base = { isSlideshowPlaying: false, isFullscreen: false, isPictureMode: false }

  it('does nothing when nothing is active', () => {
    expect(getEscapeAction(base)).toBe('none')
  })

  it('stops the slideshow before anything else', () => {
    expect(getEscapeAction({ ...base, isSlideshowPlaying: true, isFullscreen: true, isPictureMode: true })).toBe('stop-slideshow')
  })

  it('exits fullscreen before picture mode', () => {
    expect(getEscapeAction({ ...base, isFullscreen: true, isPictureMode: true })).toBe('exit-fullscreen')
  })

  it('exits picture mode when it is the only active layer', () => {
    expect(getEscapeAction({ ...base, isPictureMode: true })).toBe('exit-picture-mode')
  })

  it('exits fullscreen when not in picture mode', () => {
    expect(getEscapeAction({ ...base, isFullscreen: true })).toBe('exit-fullscreen')
  })
})
