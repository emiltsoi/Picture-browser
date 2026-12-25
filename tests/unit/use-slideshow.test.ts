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

  it('stops after visiting every image once in shuffle mode with stopAtEnd', async () => {
    vi.useFakeTimers()
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5)
    try {
      const visited: number[] = []
      const onStop = vi.fn()
      let currentIndex = 0
      const shuffleConfig: SlideshowConfig = {
        ...config,
        order: 'shuffle',
        loop: true,
        stopAtEnd: true,
      }
      const onNavigate = vi.fn((next: number) => {
        visited.push(next)
        currentIndex = next
      })

      const { rerender } = renderHook(
        ({ index }: { index: number }) =>
          useSlideshow({
            isPlaying: true,
            config: shuffleConfig,
            imageCount: 3,
            currentIndex: index,
            onNavigate,
            onStop,
          }),
        { initialProps: { index: currentIndex } },
      )

      // 3 images -> 2 transitions to reach shuffleIndex 2, then stop.
      for (let step = 0; step < 3; step++) {
        await vi.advanceTimersByTimeAsync(1000)
        rerender({ index: currentIndex })
      }

      expect(onStop).toHaveBeenCalledTimes(1)
      expect(visited).toHaveLength(2)
    } finally {
      randomSpy.mockRestore()
      vi.useRealTimers()
    }
  })

  it('stops after visiting every image once in shuffle mode with loop false', async () => {
    vi.useFakeTimers()
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0)
    try {
      const onStop = vi.fn()
      let currentIndex = 0
      const shuffleConfig: SlideshowConfig = {
        ...config,
        order: 'shuffle',
        loop: false,
        stopAtEnd: false,
      }
      const onNavigate = vi.fn((next: number) => {
        currentIndex = next
      })

      const { rerender } = renderHook(
        ({ index }: { index: number }) =>
          useSlideshow({
            isPlaying: true,
            config: shuffleConfig,
            imageCount: 3,
            currentIndex: index,
            onNavigate,
            onStop,
          }),
        { initialProps: { index: currentIndex } },
      )

      for (let step = 0; step < 3; step++) {
        await vi.advanceTimersByTimeAsync(1000)
        rerender({ index: currentIndex })
      }

      expect(onStop).toHaveBeenCalledTimes(1)
    } finally {
      randomSpy.mockRestore()
      vi.useRealTimers()
    }
  })
})
