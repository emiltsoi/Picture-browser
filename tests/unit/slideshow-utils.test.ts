import { describe, it, expect } from 'vitest'
import { normalizeSlideshowConfig, getSlideTransform } from '../../src/utils/slideshow'
import type { SlideshowConfig } from '../../src/types'

function makeConfig(overrides: Partial<SlideshowConfig> = {}): SlideshowConfig {
  return {
    intervalMs: 5000,
    order: 'forward',
    transition: 'crossfade',
    transitionMs: 500,
    loop: true,
    stopAtEnd: false,
    ...overrides,
  }
}

describe('normalizeSlideshowConfig', () => {
  it('passes through valid config unchanged', () => {
    expect(normalizeSlideshowConfig(makeConfig())).toEqual(makeConfig())
  })

  it('clamps interval into range', () => {
    expect(normalizeSlideshowConfig(makeConfig({ intervalMs: 100 })).intervalMs).toBe(1000)
    expect(normalizeSlideshowConfig(makeConfig({ intervalMs: 999999 })).intervalMs).toBe(60000)
  })

  it('clamps transition so it never outlasts the interval', () => {
    const config = normalizeSlideshowConfig(makeConfig({ intervalMs: 1000, transitionMs: 2000 }))
    expect(config.transitionMs).toBeLessThanOrEqual(config.intervalMs)
  })

  it('clamps the interval first, then the transition against it', () => {
    const config = normalizeSlideshowConfig(makeConfig({ intervalMs: 50, transitionMs: 800 }))
    expect(config.intervalMs).toBe(1000)
    expect(config.transitionMs).toBe(800)
  })

  it('repairs NaN input', () => {
    expect(normalizeSlideshowConfig(makeConfig({ intervalMs: NaN })).intervalMs).toBe(1000)
  })
})

describe('getSlideTransform', () => {
  it('forward: entering starts off-screen right, exits left', () => {
    expect(getSlideTransform(1, true, false)).toContain('translateX(100%)')
    expect(getSlideTransform(1, false, true)).toContain('translateX(-100%)')
  })

  it('reverse: entering starts off-screen left, exits right', () => {
    expect(getSlideTransform(-1, true, false)).toContain('translateX(-100%)')
    expect(getSlideTransform(-1, false, true)).toContain('translateX(100%)')
  })

  it('animating states are centered regardless of direction', () => {
    expect(getSlideTransform(1, true, true)).toBe('translate(-50%, -50%)')
    expect(getSlideTransform(-1, false, false)).toBe('translate(-50%, -50%)')
  })
})
