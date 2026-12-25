import { useCallback, useEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import type { FitMode } from '../types'
import {
  ZOOM_STEP,
  clampZoomPercent,
  getRenderedImageSize,
  getClampedPicturePan,
  getDisplayZoomPercent,
} from '../utils/zoom'
import { createWheelAccumulator } from '../utils/wheel'
import { usePersistedState } from './usePersistedState'

interface UseViewerTransformOptions {
  isPictureMode: boolean
  naturalImageSize: { width: number; height: number }
  // Keyed on path so Phase B metadata updates don't re-run transform effects.
  selectedPath: string | null
  selectedIndex: number
  viewerStageRef: React.RefObject<HTMLDivElement>
  viewerImageRef: React.RefObject<HTMLImageElement>
  renderedWidthRef: React.MutableRefObject<number>
  onNavigateNext: () => void
  onNavigatePrev: () => void
}

export function useViewerTransform({
  isPictureMode,
  naturalImageSize,
  selectedPath,
  selectedIndex,
  viewerStageRef,
  viewerImageRef,
  renderedWidthRef,
  onNavigateNext,
  onNavigatePrev,
}: UseViewerTransformOptions) {
  const [fitMode, setFitMode] = usePersistedState<FitMode>('pictureBrowser.fitMode', 'fit-screen')
  const [customZoomPercent, setCustomZoomPercent] = useState(100)
  const [picturePan, setPicturePan] = useState({ x: 0, y: 0 })

  const livePanRef = useRef({ x: 0, y: 0 })
  const panRafRef = useRef<number | null>(null)
  const doubleClickScrollRafRef = useRef<number | null>(null)
  const pendingPanRef = useRef<{ x: number; y: number } | null>(null)
  const dragStateRef = useRef<{
    isDragging: boolean
    pointerId: number | null
    startX: number
    startY: number
    scrollLeft: number
    scrollTop: number
    panX: number
    panY: number
  }>({
    isDragging: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
    panX: 0,
    panY: 0,
  })
  const pointerStateRef = useRef<{ activePointers: Map<number, { x: number; y: number }>; initialDistance: number; initialZoom: number }>({
    activePointers: new Map(),
    initialDistance: 0,
    initialZoom: 100,
  })
  const wheelAccumulatorRef = useRef(createWheelAccumulator())

  const cancelPendingPanRaf = useCallback(() => {
    if (panRafRef.current !== null) {
      cancelAnimationFrame(panRafRef.current)
      panRafRef.current = null
    }
  }, [])

  const cancelPendingDoubleClickScrollRaf = useCallback(() => {
    if (doubleClickScrollRafRef.current !== null) {
      cancelAnimationFrame(doubleClickScrollRafRef.current)
      doubleClickScrollRafRef.current = null
    }
  }, [])

  const getCurrentClampedPicturePan = useCallback(
    (nextPanX: number, nextPanY: number) => {
      const stage = viewerStageRef.current
      const viewport = stage
        ? { width: stage.clientWidth, height: stage.clientHeight }
        : { width: window.innerWidth, height: window.innerHeight }
      return getClampedPicturePan(
        { x: nextPanX, y: nextPanY },
        getRenderedImageSize(naturalImageSize, fitMode, customZoomPercent, viewport),
        viewport,
      )
    },
    [naturalImageSize, fitMode, customZoomPercent, viewerStageRef],
  )

  const getCurrentDisplayZoomPercent = useCallback(() => {
    const imageElement = viewerImageRef.current
    const baseWidth = imageElement?.naturalWidth ?? naturalImageSize.width
    const currentRenderedWidth = imageElement ? imageElement.getBoundingClientRect().width : renderedWidthRef.current

    return getDisplayZoomPercent(
      naturalImageSize,
      fitMode,
      customZoomPercent,
      isPictureMode,
      baseWidth,
      currentRenderedWidth,
    )
  }, [viewerImageRef, naturalImageSize, renderedWidthRef, fitMode, customZoomPercent, isPictureMode])

  const changeFitMode = useCallback((nextFitMode: FitMode) => {
    if (nextFitMode !== fitMode && selectedPath) {
      setCustomZoomPercent(getCurrentDisplayZoomPercent())
    }

    pendingPanRef.current = null
    cancelPendingDoubleClickScrollRaf()
    setFitMode(nextFitMode)
    cancelPendingPanRaf()
    livePanRef.current = { x: 0, y: 0 }
    setPicturePan({ x: 0, y: 0 })
  }, [fitMode, selectedPath, getCurrentDisplayZoomPercent, setFitMode, cancelPendingPanRaf, cancelPendingDoubleClickScrollRaf])

  const zoomIn = useCallback(() => {
    if (fitMode === 'custom') {
      setCustomZoomPercent((current) => clampZoomPercent(current + ZOOM_STEP))
    } else {
      setCustomZoomPercent(clampZoomPercent(getCurrentDisplayZoomPercent() + ZOOM_STEP))
      setFitMode('custom')
    }
  }, [fitMode, getCurrentDisplayZoomPercent, setFitMode])

  const zoomOut = useCallback(() => {
    if (fitMode === 'custom') {
      setCustomZoomPercent((current) => clampZoomPercent(current - ZOOM_STEP))
    } else {
      setCustomZoomPercent(clampZoomPercent(getCurrentDisplayZoomPercent() - ZOOM_STEP))
      setFitMode('custom')
    }
  }, [fitMode, getCurrentDisplayZoomPercent, setFitMode])

  // Does the image currently overflow the stage enough to be pannable?
  // Wheel should scroll what overflows and only navigate when it doesn't.
  function getWheelPanOverflow(): { vertical: boolean; horizontal: boolean } {
    const stage = viewerStageRef.current
    if (!stage) {
      return { vertical: false, horizontal: false }
    }
    if (!isPictureMode) {
      return {
        vertical: stage.scrollHeight > stage.clientHeight + 1,
        horizontal: stage.scrollWidth > stage.clientWidth + 1,
      }
    }
    const viewport = { width: stage.clientWidth, height: stage.clientHeight }
    const rendered = getRenderedImageSize(naturalImageSize, fitMode, customZoomPercent, viewport)
    return {
      vertical: rendered.height > viewport.height + 1,
      horizontal: rendered.width > viewport.width + 1,
    }
  }

  function handleViewerWheel(event: WheelEvent) {
    if (event.ctrlKey) {
      event.preventDefault()
      const delta = event.deltaY > 0 ? -ZOOM_STEP : ZOOM_STEP
      const baseZoom = fitMode === 'custom' ? customZoomPercent : getCurrentDisplayZoomPercent()
      setCustomZoomPercent(clampZoomPercent(baseZoom + delta))
      setFitMode('custom')
      return
    }

    event.preventDefault()

    // Zoomed beyond the stage: the wheel pans the image instead of flipping
    // pages — navigation while zoomed-in is what the arrow keys are for.
    // Raw deltas here (no accumulation): panning should feel like scrolling,
    // not stepping. Shift+wheel pans horizontally when the image is wide.
    const overflow = getWheelPanOverflow()
    if (event.shiftKey && overflow.horizontal) {
      panWheelAxis('x', event.deltaY)
      return
    }
    if (overflow.vertical) {
      panWheelAxis('y', event.deltaY)
      return
    }

    // Gestures, not events: one navigation per accumulated threshold, so a
    // trackpad flick is one flip while a fast clicky wheel still flies.
    const direction = wheelAccumulatorRef.current.push(event.deltaY, event.timeStamp)
    if (direction > 0) {
      onNavigateNext()
    } else if (direction < 0) {
      onNavigatePrev()
    }
  }

  function panWheelAxis(axis: 'x' | 'y', delta: number) {
    const stage = viewerStageRef.current
    if (!stage) {
      return
    }
    if (!isPictureMode) {
      if (axis === 'x') {
        stage.scrollLeft += delta
      } else {
        stage.scrollTop += delta
      }
      return
    }
    setPicturePan((current) => {
      const next = getCurrentClampedPicturePan(
        axis === 'x' ? current.x - delta : current.x,
        axis === 'y' ? current.y - delta : current.y,
      )
      livePanRef.current = next
      return next
    })
  }

  function handleViewerPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return
    }

    const stage = event.currentTarget as HTMLDivElement
    const pointerState = pointerStateRef.current
    pointerState.activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY })

    // Capture every pointer, not just the second: losing the first pointer's
    // events mid-pinch or mid-drag breaks gesture tracking.
    stage.setPointerCapture?.(event.pointerId)

    if (pointerState.activePointers.size === 1) {
      const canPanHorizontally = isPictureMode ? true : stage.scrollWidth > stage.clientWidth
      const canPanVertically = isPictureMode ? true : stage.scrollHeight > stage.clientHeight
      if (canPanHorizontally || canPanVertically) {
        dragStateRef.current = {
          isDragging: true,
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          scrollLeft: stage.scrollLeft,
          scrollTop: stage.scrollTop,
          panX: livePanRef.current.x,
          panY: livePanRef.current.y,
        }
        stage.classList.add('viewer-stage-dragging')
        if (event.pointerType === 'mouse') {
          event.preventDefault()
        }
      }
    } else if (pointerState.activePointers.size === 2) {
      if (dragStateRef.current.isDragging) {
        dragStateRef.current.isDragging = false
        dragStateRef.current.pointerId = null
        stage.classList.remove('viewer-stage-dragging')
        cancelPendingPanRaf()
        if (isPictureMode) {
          setPicturePan(livePanRef.current)
        }
      }
      const pointers = Array.from(pointerState.activePointers.values())
      const dx = pointers[1].x - pointers[0].x
      const dy = pointers[1].y - pointers[0].y
      pointerState.initialDistance = Math.sqrt(dx * dx + dy * dy)
      pointerState.initialZoom = getCurrentDisplayZoomPercent()
    }
  }

  function handleViewerPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const pointers = pointerStateRef.current.activePointers

    if (
      pointers.size === 1 &&
      dragStateRef.current.isDragging &&
      dragStateRef.current.pointerId === event.pointerId
    ) {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      const stage = viewerStageRef.current
      const dragState = dragStateRef.current
      if (!stage) {
        return
      }
      const deltaX = event.clientX - dragState.startX
      const deltaY = event.clientY - dragState.startY
      if (isPictureMode) {
        const clamped = getCurrentClampedPicturePan(dragState.panX + deltaX, dragState.panY + deltaY)
        livePanRef.current = clamped
        if (panRafRef.current === null) {
          panRafRef.current = requestAnimationFrame(() => {
            panRafRef.current = null
            const img = viewerImageRef.current
            if (img) {
              img.style.transform = `translate(${livePanRef.current.x}px, ${livePanRef.current.y}px)`
            }
          })
        }
        return
      }
      stage.scrollLeft = dragState.scrollLeft - deltaX
      stage.scrollTop = dragState.scrollTop - deltaY
      return
    }

    if (pointers.size === 2 && pointers.has(event.pointerId)) {
      const otherId = Array.from(pointers.keys()).find((id) => id !== event.pointerId)
      if (otherId === undefined) return

      const other = pointers.get(otherId)
      if (!other) return

      const dx = other.x - event.clientX
      const dy = other.y - event.clientY
      const distance = Math.sqrt(dx * dx + dy * dy)

      if (pointerStateRef.current.initialDistance > 0) {
        const scale = distance / pointerStateRef.current.initialDistance
        const newZoom = clampZoomPercent(pointerStateRef.current.initialZoom * scale)
        setCustomZoomPercent(newZoom)
        if (fitMode !== 'custom') {
          setFitMode('custom')
        }
      }

      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    }
  }

  function handleViewerPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const stage = viewerStageRef.current
    pointerStateRef.current.activePointers.delete(event.pointerId)
    if (stage?.hasPointerCapture?.(event.pointerId)) {
      stage.releasePointerCapture(event.pointerId)
    }
    if (pointerStateRef.current.activePointers.size < 2) {
      pointerStateRef.current.initialDistance = 0
    }
    if (dragStateRef.current.isDragging && dragStateRef.current.pointerId === event.pointerId) {
      dragStateRef.current.isDragging = false
      dragStateRef.current.pointerId = null
      stage?.classList.remove('viewer-stage-dragging')
      cancelPendingPanRaf()
      if (isPictureMode) {
        setPicturePan(livePanRef.current)
      }
    }
  }

  // Universal image-viewer affordance: double-click toggles fit ↔ 100%,
  // anchoring the clicked image point under the cursor when zooming in.
  function handleViewerDoubleClick(event?: ReactMouseEvent<HTMLDivElement>) {
    if (fitMode === 'actual' || fitMode === 'custom') {
      changeFitMode('fit-screen')
      return
    }

    const stage = viewerStageRef.current
    const img = viewerImageRef.current
    const imgRect = img?.getBoundingClientRect()
    const stageRect = stage?.getBoundingClientRect()

    const hasAnchor = Boolean(
      event &&
      stage &&
      img &&
      imgRect &&
      stageRect &&
      imgRect.width > 0 &&
      imgRect.height > 0,
    )

    if (!hasAnchor || !event || !stage || !imgRect || !stageRect) {
      changeFitMode('actual')
      return
    }

    const fracX = Math.max(0, Math.min(1, (event.clientX - imgRect.left) / imgRect.width))
    const fracY = Math.max(0, Math.min(1, (event.clientY - imgRect.top) / imgRect.height))
    const cursorX = event.clientX - stageRect.left
    const cursorY = event.clientY - stageRect.top

    if (isPictureMode) {
      const viewport = {
        width: stageRect.width > 0 ? stageRect.width : stage.clientWidth,
        height: stageRect.height > 0 ? stageRect.height : stage.clientHeight,
      }
      if (naturalImageSize.width > 0 && naturalImageSize.height > 0) {
        const targetPanX = (0.5 - fracX) * naturalImageSize.width + (cursorX - viewport.width / 2)
        const targetPanY = (0.5 - fracY) * naturalImageSize.height + (cursorY - viewport.height / 2)
        const clamped = getClampedPicturePan(
          { x: targetPanX, y: targetPanY },
          { width: naturalImageSize.width, height: naturalImageSize.height },
          viewport,
        )
        pendingPanRef.current = clamped
        if (selectedPath) {
          setCustomZoomPercent(getCurrentDisplayZoomPercent())
        }
        cancelPendingDoubleClickScrollRaf()
        cancelPendingPanRaf()
        livePanRef.current = clamped
        setPicturePan(clamped)
        setFitMode('actual')
        return
      }
      changeFitMode('actual')
      return
    }

    changeFitMode('actual')
    doubleClickScrollRafRef.current = requestAnimationFrame(() => {
      doubleClickScrollRafRef.current = null
      const currentStage = viewerStageRef.current
      const currentImg = viewerImageRef.current
      if (!currentStage || !currentImg) {
        return
      }
      const imgRectAfter = currentImg.getBoundingClientRect()
      if (imgRectAfter.width <= 0 || imgRectAfter.height <= 0) {
        return
      }
      const stageRectAfter = currentStage.getBoundingClientRect()
      const imgOffsetLeft = imgRectAfter.left - stageRectAfter.left + currentStage.scrollLeft
      const imgOffsetTop = imgRectAfter.top - stageRectAfter.top + currentStage.scrollTop
      currentStage.scrollLeft = Math.max(0, imgOffsetLeft + fracX * imgRectAfter.width - cursorX)
      currentStage.scrollTop = Math.max(0, imgOffsetTop + fracY * imgRectAfter.height - cursorY)
    })
  }

  const wheelHandlerRef = useRef<(event: WheelEvent) => void>(() => {})
  useEffect(() => {
    wheelHandlerRef.current = handleViewerWheel
  })

  // React registers onWheel as a passive listener at the root, which makes
  // preventDefault() a no-op — bind a native non-passive listener on the stage.
  // Keyed on path (not the item object) so background dimension merges don't
  // churn the listener subscription.
  useEffect(() => {
    const stage = viewerStageRef.current
    if (!stage) return
    const listener = (event: WheelEvent) => wheelHandlerRef.current(event)
    stage.addEventListener('wheel', listener, { passive: false })
    return () => stage.removeEventListener('wheel', listener)
  }, [viewerStageRef, selectedPath])

  // The grab cursor is an affordance: it must only show while the image can
  // actually be panned, not on every stage.
  useEffect(() => {
    const stage = viewerStageRef.current
    if (!stage) {
      return
    }
    const update = () => {
      const canPan = isPictureMode
        ? true
        : stage.scrollWidth > stage.clientWidth || stage.scrollHeight > stage.clientHeight
      stage.classList.toggle('viewer-stage-pannable', canPan)
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [isPictureMode, fitMode, customZoomPercent, naturalImageSize, selectedPath, viewerStageRef])

  useEffect(() => cancelPendingPanRaf, [cancelPendingPanRaf])
  useEffect(() => cancelPendingDoubleClickScrollRaf, [cancelPendingDoubleClickScrollRaf])

  // Pan resets only when the image or the mode changes — never on zoom.
  // Keying this on zoom made every Ctrl+wheel tick snap the pan back to
  // center, which made zooming into a detail impossible. As the image
  // geometry changes the pan is instead re-clamped by the effect below.
  useEffect(() => {
    cancelPendingPanRaf()
    if (pendingPanRef.current !== null) {
      const nextPan = pendingPanRef.current
      pendingPanRef.current = null
      livePanRef.current = nextPan
      setPicturePan(nextPan)
      return
    }
    livePanRef.current = { x: 0, y: 0 }
    setPicturePan({ x: 0, y: 0 })
  }, [selectedIndex, isPictureMode, fitMode, cancelPendingPanRaf])

  // Recompute renderedWidthRef on window resize and fit mode changes
  useEffect(() => {
    const updateRenderedWidth = () => {
      const imageElement = viewerImageRef.current
      if (imageElement && imageElement.naturalWidth > 0) {
        renderedWidthRef.current = imageElement.getBoundingClientRect().width
      }
    }

    updateRenderedWidth()
    window.addEventListener('resize', updateRenderedWidth)
    return () => window.removeEventListener('resize', updateRenderedWidth)
  }, [fitMode, customZoomPercent, selectedPath, viewerImageRef, renderedWidthRef])

  useEffect(() => {
    if (!isPictureMode) {
      return
    }

    const stage = viewerStageRef.current
    if (stage) {
      stage.scrollLeft = 0
      stage.scrollTop = 0
    }

    setPicturePan((current) => {
      const next = getCurrentClampedPicturePan(current.x, current.y)
      livePanRef.current = next
      return next
    })
  }, [isPictureMode, selectedPath, viewerStageRef, getCurrentClampedPicturePan])

  return {
    fitMode,
    customZoomPercent,
    picturePan,
    changeFitMode,
    setCustomZoomPercent,
    zoomIn,
    zoomOut,
    onDoubleClick: handleViewerDoubleClick,
    onPointerDown: handleViewerPointerDown,
    onPointerMove: handleViewerPointerMove,
    onPointerUp: handleViewerPointerUp,
    onPointerCancel: handleViewerPointerUp,
  }
}
