import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useViewerTransform } from '../../src/hooks/useViewerTransform'

function makeStage(overrides: Partial<HTMLDivElement> = {}) {
  const classes = new Set<string>()
  const captured = new Set<number>()
  const stage = {
    clientWidth: 800,
    clientHeight: 600,
    scrollWidth: 800,
    scrollHeight: 600,
    scrollLeft: 0,
    scrollTop: 0,
    classList: {
      add: (name: string) => classes.add(name),
      remove: (name: string) => classes.delete(name),
      toggle: (name: string, force?: boolean) => {
        if (force === undefined) {
          if (classes.has(name)) {
            classes.delete(name)
          } else {
            classes.add(name)
          }
        } else if (force) {
          classes.add(name)
        } else {
          classes.delete(name)
        }
      },
      contains: (name: string) => classes.has(name),
    },
    setPointerCapture: vi.fn((id: number) => captured.add(id)),
    hasPointerCapture: vi.fn((id: number) => captured.has(id)),
    releasePointerCapture: vi.fn((id: number) => captured.delete(id)),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    ...overrides,
  }
  return { stage: stage as unknown as HTMLDivElement, classes }
}

function setup(
  overrides: Partial<HTMLDivElement> = {},
  options: Partial<Parameters<typeof useViewerTransform>[0]> = {},
  imageElement: HTMLImageElement | null = null,
) {
  const { stage, classes } = makeStage(overrides)
  const stageRef = { current: stage }
  const imageRef = { current: imageElement }
  const renderedWidthRef = { current: 0 }
  const { result } = renderHook(() =>
    useViewerTransform({
      isPictureMode: false,
      naturalImageSize: { width: 4000, height: 3000 },
      selectedPath: '/a/1.jpg',
      selectedIndex: 0,
      viewerStageRef: stageRef,
      viewerImageRef: imageRef,
      renderedWidthRef,
      onNavigateNext: vi.fn(),
      onNavigatePrev: vi.fn(),
      ...options,
    }),
  )
  return { result, stage, classes, stageRef, renderedWidthRef }
}

function pointer(event: Record<string, unknown>) {
  return {
    pointerId: 1,
    button: 0,
    clientX: 0,
    clientY: 0,
    pointerType: 'touch',
    currentTarget: undefined,
    preventDefault: vi.fn(),
    ...event,
  } as unknown as React.PointerEvent<HTMLDivElement>
}

describe('useViewerTransform unified pointer pan', () => {
  it('one-finger touch drag pans an overflowing image', () => {
    const { result, stage } = setup({ scrollWidth: 2000, scrollHeight: 600 })
    result.current.onPointerDown(pointer({ currentTarget: stage, clientX: 500, clientY: 300 }))
    result.current.onPointerMove(pointer({ currentTarget: stage, clientX: 400, clientY: 300 }))
    expect(stage.scrollLeft).toBe(100)
    result.current.onPointerUp(pointer({ currentTarget: stage }))
    result.current.onPointerMove(pointer({ currentTarget: stage, clientX: 300, clientY: 300 }))
    expect(stage.scrollLeft).toBe(100)
  })

  it('one-finger drag does nothing when the image fits', () => {
    const { result, stage } = setup()
    result.current.onPointerDown(pointer({ currentTarget: stage, clientX: 500, clientY: 300 }))
    result.current.onPointerMove(pointer({ currentTarget: stage, clientX: 400, clientY: 300 }))
    expect(stage.scrollLeft).toBe(0)
  })

  it('primary-button mouse drag pans via Pointer Events and releases capture', () => {
    const { result, stage, classes } = setup({ scrollWidth: 2000, scrollHeight: 600 })
    const downEvent = pointer({
      currentTarget: stage,
      pointerType: 'mouse',
      button: 0,
      clientX: 500,
      clientY: 300,
    })
    result.current.onPointerDown(downEvent)
    expect(downEvent.preventDefault).toHaveBeenCalledTimes(1)
    expect(classes.has('viewer-stage-dragging')).toBe(true)

    result.current.onPointerMove(
      pointer({ currentTarget: stage, pointerType: 'mouse', clientX: 350, clientY: 300 }),
    )
    expect(stage.scrollLeft).toBe(150)

    result.current.onPointerUp(pointer({ currentTarget: stage, pointerType: 'mouse' }))
    expect(classes.has('viewer-stage-dragging')).toBe(false)
    expect(stage.releasePointerCapture).toHaveBeenCalledWith(1)
  })

  it('ignores non-primary mouse buttons', () => {
    const { result, stage, classes } = setup({ scrollWidth: 2000, scrollHeight: 600 })
    const downEvent = pointer({
      currentTarget: stage,
      pointerType: 'mouse',
      button: 2,
      clientX: 500,
      clientY: 300,
    })
    result.current.onPointerDown(downEvent)
    result.current.onPointerMove(
      pointer({ currentTarget: stage, pointerType: 'mouse', button: 2, clientX: 350, clientY: 300 }),
    )
    expect(stage.scrollLeft).toBe(0)
    expect(classes.has('viewer-stage-dragging')).toBe(false)
    expect(stage.setPointerCapture).not.toHaveBeenCalled()
    expect(downEvent.preventDefault).not.toHaveBeenCalled()
  })

  it('two-finger pinch zooms and cancels active drag cleanly', () => {
    const { result, stage, classes, renderedWidthRef } = setup({ scrollWidth: 2000, scrollHeight: 600 })
    renderedWidthRef.current = 800
    act(() => {
      result.current.onPointerDown(pointer({ pointerId: 1, currentTarget: stage, clientX: 0, clientY: 0 }))
      expect(classes.has('viewer-stage-dragging')).toBe(true)
      result.current.onPointerDown(pointer({ pointerId: 2, currentTarget: stage, clientX: 100, clientY: 0 }))
      expect(classes.has('viewer-stage-dragging')).toBe(false)
      result.current.onPointerMove(pointer({ pointerId: 2, currentTarget: stage, clientX: 200, clientY: 0 }))
    })
    // Zoom percent is relative to the original pixels: a 4000px image fitted
    // into an 800px stage reads 20%, and doubling the finger distance doubles
    // it — the assertion is on the change, not on an absolute scale.
    expect(result.current.fitMode).toBe('custom')
    expect(result.current.customZoomPercent).toBeGreaterThan(20)

    // Lifting one finger and moving the remaining finger must not jump scrollLeft
    // from the cancelled drag.
    act(() => {
      result.current.onPointerUp(pointer({ pointerId: 2, currentTarget: stage }))
      result.current.onPointerMove(pointer({ pointerId: 1, currentTarget: stage, clientX: 300, clientY: 0 }))
    })
    expect(stage.scrollLeft).toBe(0)
  })

  it('picture-mode drag updates DOM transform via rAF and commits pan state on pointerup', () => {
    const rafCallbacks: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafCallbacks.push(cb)
      return rafCallbacks.length
    })
    const cancelRaf = vi.fn()
    vi.stubGlobal('cancelAnimationFrame', cancelRaf)

    const img = document.createElement('img')
    const { result, stage } = setup(
      { clientWidth: 800, clientHeight: 600 },
      { isPictureMode: true, naturalImageSize: { width: 4000, height: 3000 } },
      img,
    )

    // Switch to actual size so the image overflows and pan is non-zero.
    act(() => {
      result.current.changeFitMode('actual')
    })

    result.current.onPointerDown(pointer({ currentTarget: stage, pointerType: 'mouse', clientX: 400, clientY: 300 }))
    result.current.onPointerMove(pointer({ currentTarget: stage, pointerType: 'mouse', clientX: 350, clientY: 260 }))
    result.current.onPointerMove(pointer({ currentTarget: stage, pointerType: 'mouse', clientX: 300, clientY: 220 }))

    // Coalesced to a single rAF; React state has NOT updated mid-drag.
    expect(rafCallbacks).toHaveLength(1)
    expect(result.current.picturePan).toEqual({ x: 0, y: 0 })

    // Running rAF writes the latest clamped transform directly to the DOM.
    rafCallbacks.shift()?.(16)
    expect(img.style.transform).toBe('translate(-100px, -80px)')
    expect(result.current.picturePan).toEqual({ x: 0, y: 0 })

    // Releasing commits the final pan position into React state once.
    act(() => {
      result.current.onPointerUp(pointer({ currentTarget: stage, pointerType: 'mouse' }))
    })
    expect(result.current.picturePan).toEqual({ x: -100, y: -80 })

    vi.unstubAllGlobals()
  })
})

describe('useViewerTransform pannable affordance', () => {
  it('shows the grab cursor only while the image can pan', () => {
    const overflowing = setup({ scrollWidth: 2000, scrollHeight: 600 })
    expect(overflowing.classes.has('viewer-stage-pannable')).toBe(true)

    const fitting = setup()
    expect(fitting.classes.has('viewer-stage-pannable')).toBe(false)
  })
})
