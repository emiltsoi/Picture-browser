import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useSlideshow } from '../../src/hooks/useSlideshow'
import type { SlideshowConfig } from '../../src/types'

const config: SlideshowConfig = {
  intervalMs: 1000,
  order: 'forward',
  transition: 'none',
  transitionMs: 200,
  loop: true,
  stopAtEnd: false,
}

function baseProps(overrides: Record<string, unknown> = {}) {
  return {
    isPlaying: true,
    config,
    imageCount: 3,
    currentIndex: 0,
    onNavigate: vi.fn(),
    onStop: vi.fn(),
    ...overrides,
  }
}

describe('useSlideshow', () => {
  it('stops the show when the image list empties mid-playback', () => {
    const onStop = vi.fn()
    const props = baseProps({ onStop })
    const { rerender } = renderHook((p) => useSlideshow(p), { initialProps: props })

    expect(onStop).not.toHaveBeenCalled()

    // A tag filter excluding everything empties the list mid-show.
    rerender({ ...props, imageCount: 0 })

    expect(onStop).toHaveBeenCalledTimes(1)
  })

  it('does not fire onStop on mount when nothing is playing', () => {
    const onStop = vi.fn()
    renderHook(() => useSlideshow(baseProps({ isPlaying: false, imageCount: 0, onStop })))
    expect(onStop).not.toHaveBeenCalled()
  })

  it('navigates forward on the interval while playing', async () => {
    vi.useFakeTimers()
    try {
      const onNavigate = vi.fn()
      renderHook(() => useSlideshow(baseProps({ onNavigate })))
      await vi.advanceTimersByTimeAsync(1100)
      expect(onNavigate).toHaveBeenCalledWith(1)
    } finally {
      vi.useRealTimers()
    }
  })
})
