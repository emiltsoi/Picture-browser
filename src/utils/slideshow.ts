import type { SlideshowConfig } from '../types'

// Cross-field validation for slideshow settings. The dialog inputs clamp
// their own min/max, but nothing enforced the invariant that matters most:
// a transition longer than its interval means images never finish landing
// before the next one starts. Also validates persisted config from
// localStorage, which users can corrupt by hand.
function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min
  }
  return Math.max(min, Math.min(max, value))
}

export function normalizeSlideshowConfig(config: SlideshowConfig): SlideshowConfig {
  const intervalMs = clamp(config.intervalMs, 1000, 60000)
  const transitionMs = clamp(config.transitionMs, 200, Math.min(1000, intervalMs))
  return { ...config, intervalMs, transitionMs }
}

// Direction-aware slide geometry. Forward navigation enters from the right
// and exits left; reverse mirrors it. Without this, backward navigation
// visually slides images in the direction they conceptually came FROM,
// which reads as the viewer moving the wrong way.
export function getSlideTransform(
  direction: 1 | -1,
  isEntering: boolean,
  animating: boolean,
): string {
  const centered = 'translate(-50%, -50%)'
  if (isEntering) {
    // Entering starts off-screen on the side it travels FROM
    const from = direction === 1 ? '100%' : '-100%'
    return animating ? centered : `${centered} translateX(${from})`
  }
  // Exiting ends off-screen on the side it travels TO
  const to = direction === 1 ? '-100%' : '100%'
  return animating ? `${centered} translateX(${to})` : centered
}
