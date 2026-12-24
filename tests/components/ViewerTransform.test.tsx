import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useViewerTransform } from '../../src/hooks/useViewerTransform'
import type { ImageItem } from '../../src/types'

const image: ImageItem = {
  path: '/a/1.jpg',
  name: '1.jpg',
  size: 1,
  modifiedTime: 1000,
  width: 4000,
  height: 3000,
  resolution: 12000000,
  mimeType: 'image/jpeg',
  isAnimated: false,
}

function makeStage(overrides: Partial<HTMLDivElement> = {}) {
  const classes = new Set<string>()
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
    setPointerCapture: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    ...overrides,
  }
  return { stage: stage as unknown as HTMLDivElement, classes }
}

function setup(overrides: Partial<HTMLDivElement> = {}, options: Partial<Parameters<typeof useViewerTransform>[0]> = {}) {
  const { stage, classes } = makeStage(overrides)
  const stageRef = { current: stage }
  const imageRef = { current: null }
  const renderedWidthRef = { current: 0 }
  const { result } = renderHook(() =>
    useViewerTransform({
      isPictureMode: false,
      naturalImageSize: { width: 4000, height: 3000 },
      selectedImageUrl: 'pbimg://local/?path=/a/1.jpg',
      selectedImage: image,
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
    clientX: 0,
    clientY: 0,
    pointerType: 'touch',
    currentTarget: undefined,
    ...event,
  } as unknown as React.PointerEvent<HTMLDivElement>
}

describe('useViewerTransform touch pan', () => {
  it('one-finger drag pans an overflowing image', () => {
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

  it('mouse pointers are left to the mousedown path — no double-apply', () => {
    const { result, stage } = setup({ scrollWidth: 2000, scrollHeight: 600 })
    result.current.onPointerDown(pointer({ currentTarget: stage, pointerType: 'mouse', clientX: 500, clientY: 300 }))
    result.current.onPointerMove(pointer({ currentTarget: stage, pointerType: 'mouse', clientX: 400, clientY: 300 }))
    expect(stage.scrollLeft).toBe(0)
  })

  it('two-finger pinch still zooms', () => {
    const { result, stage, renderedWidthRef } = setup()
    renderedWidthRef.current = 800
    act(() => {
      result.current.onPointerDown(pointer({ pointerId: 1, currentTarget: stage, clientX: 0, clientY: 0 }))
      result.current.onPointerDown(pointer({ pointerId: 2, currentTarget: stage, clientX: 100, clientY: 0 }))
      result.current.onPointerMove(pointer({ pointerId: 2, currentTarget: stage, clientX: 200, clientY: 0 }))
    })
    // Zoom percent is relative to the original pixels: a 4000px image fitted
    // into an 800px stage reads 20%, and doubling the finger distance doubles
    // it — the assertion is on the change, not on an absolute scale.
    expect(result.current.fitMode).toBe('custom')
    expect(result.current.customZoomPercent).toBeGreaterThan(20)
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
