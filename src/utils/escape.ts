// What Escape should leave first. The rule: outermost-transient-first —
// the layer the user most recently entered is the first one Escape peels
// off. Modals are absent from this chain because they own the keyboard
// while open (see the keydown handler in App.tsx).
export type EscapeAction = 'stop-slideshow' | 'exit-fullscreen' | 'exit-picture-mode' | 'none'

export function getEscapeAction(state: {
  isSlideshowPlaying: boolean
  isFullscreen: boolean
  isPictureMode: boolean
}): EscapeAction {
  if (state.isSlideshowPlaying) {
    return 'stop-slideshow'
  }
  if (state.isFullscreen) {
    return 'exit-fullscreen'
  }
  if (state.isPictureMode) {
    return 'exit-picture-mode'
  }
  return 'none'
}
