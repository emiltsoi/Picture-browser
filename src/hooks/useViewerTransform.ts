import { useCallback, useEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import type { FitMode, ImageItem } from '../types'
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
  selectedImageUrl: string
  // Signals that trigger a re-bind of the stage wheel listener or a pan reset.
  selectedImage: ImageItem | null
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
  selectedImageUrl,
  selectedImage,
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

  const dragStateRef = useRef<{ isDragging: boolean; startX: number; startY: number; scrollLeft: number; scrollTop: number; panX: number; panY: number }>({
    isDragging: false,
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

  function getCurrentDisplayZoomPercent() {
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
  }

  function syncCustomZoomFromCurrentDisplay() {
    setCustomZoomPercent(getCurrentDisplayZoomPercent())
  }

  function changeFitMode(nextFitMode: FitMode) {
    if (nextFitMode !== fitMode && selectedImageUrl) {
      syncCustomZoomFromCurrentDisplay()
    }

    setFitMode(nextFitMode)
    setPicturePan({ x: 0, y: 0 })
  }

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
    setPicturePan((current) =>
      getCurrentClampedPicturePan(
        axis === 'x' ? current.x - delta : current.x,
        axis === 'y' ? current.y - delta : current.y,
      ),
    )
  }

  function handleViewerPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const stage = event.currentTarget as HTMLDivElement
    pointerStateRef.current.activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY })

    // Capture every pointer, not just the second: losing the first pointer's
    // events mid-pinch breaks the gesture's geometry tracking.
    stage.setPointerCapture(event.pointerId)

    if (pointerStateRef.current.activePointers.size === 1 && event.pointerType !== 'mouse') {
      // One-finger drag pans when the image overflows — the touch equivalent
      // of the mouse drag below. Mouse pointers are left to the mousedown
      // path so the two never double-apply the same drag.
      const canPanHorizontally = isPictureMode ? true : stage.scrollWidth > stage.clientWidth
      const canPanVertically = isPictureMode ? true : stage.scrollHeight > stage.clientHeight
      if (canPanHorizontally || canPanVertically) {
        dragStateRef.current = {
          isDragging: true,
          startX: event.clientX,
          startY: event.clientY,
          scrollLeft: stage.scrollLeft,
          scrollTop: stage.scrollTop,
          panX: picturePan.x,
          panY: picturePan.y,
        }
        stage.classList.add('viewer-stage-dragging')
      }
    }

    if (pointerStateRef.current.activePointers.size === 2) {
      const pointers = Array.from(pointerStateRef.current.activePointers.values())
      const dx = pointers[1].x - pointers[0].x
      const dy = pointers[1].y - pointers[0].y
      pointerStateRef.current.initialDistance = Math.sqrt(dx * dx + dy * dy)
      pointerStateRef.current.initialZoom = getCurrentDisplayZoomPercent()
    }
  }

  function handleViewerPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const pointers = pointerStateRef.current.activePointers

    if (pointers.size === 1 && dragStateRef.current.isDragging && event.pointerType !== 'mouse') {
      const stage = viewerStageRef.current
      const dragState = dragStateRef.current
      if (!stage) {
        return
      }
      const deltaX = event.clientX - dragState.startX
      const deltaY = event.clientY - dragState.startY
      if (isPictureMode) {
        setPicturePan(getCurrentClampedPicturePan(dragState.panX + deltaX, dragState.panY + deltaY))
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
    pointerStateRef.current.activePointers.delete(event.pointerId)
    if (pointerStateRef.current.activePointers.size < 2) {
      pointerStateRef.current.initialDistance = 0
    }
    if (pointerStateRef.current.activePointers.size === 0 && dragStateRef.current.isDragging) {
      dragStateRef.current.isDragging = false
      viewerStageRef.current?.classList.remove('viewer-stage-dragging')
    }
  }

  // Universal image-viewer affordance: double-click toggles fit ↔ 100%.
  function handleViewerDoubleClick() {
    if (fitMode === 'actual' || fitMode === 'custom') {
      changeFitMode('fit-screen')
    } else {
      changeFitMode('actual')
    }
  }

  function handleViewerMouseDown(event: ReactMouseEvent<HTMLDivElement>) {
    const stage = event.currentTarget
    if (!stage) {
      return
    }

    if (event.button !== 0) {
      return
    }

    const canPanHorizontally = isPictureMode ? true : stage.scrollWidth > stage.clientWidth
    const canPanVertically = isPictureMode ? true : stage.scrollHeight > stage.clientHeight

    if (!canPanHorizontally && !canPanVertically) {
      return
    }

    dragStateRef.current = {
      isDragging: true,
      startX: event.clientX,
      startY: event.clientY,
      scrollLeft: stage.scrollLeft,
      scrollTop: stage.scrollTop,
      panX: picturePan.x,
      panY: picturePan.y,
    }

    event.preventDefault()
    event.stopPropagation()
    stage.classList.add('viewer-stage-dragging')
  }

  const wheelHandlerRef = useRef<(event: WheelEvent) => void>(() => {})
  useEffect(() => {
    wheelHandlerRef.current = handleViewerWheel
  })

  // React registers onWheel as a passive listener at the root, which makes
  // preventDefault() a no-op — bind a native non-passive listener on the stage.
  // Keyed on path (not the item object) so background dimension merges don't
  // churn the listener subscription.
  const selectedPath = selectedImage?.path ?? null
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
  }, [isPictureMode, fitMode, customZoomPercent, naturalImageSize, selectedImageUrl, viewerStageRef])

  useEffect(() => {
    const onMouseMove = (event: MouseEvent) => {
      const stage = viewerStageRef.current
      const dragState = dragStateRef.current

      if (!stage || !dragState.isDragging) {
        return
      }

      const deltaX = event.clientX - dragState.startX
      const deltaY = event.clientY - dragState.startY

      if (isPictureMode) {
        setPicturePan(getCurrentClampedPicturePan(dragState.panX + deltaX, dragState.panY + deltaY))
        return
      }

      stage.scrollLeft = dragState.scrollLeft - deltaX
      stage.scrollTop = dragState.scrollTop - deltaY
    }

    const onMouseUp = () => {
      const stage = viewerStageRef.current
      dragStateRef.current.isDragging = false
      stage?.classList.remove('viewer-stage-dragging')
    }

    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)

    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [isPictureMode, viewerStageRef, getCurrentClampedPicturePan])

  // Pan resets only when the image or the mode changes — never on zoom.
  // Keying this on zoom made every Ctrl+wheel tick snap the pan back to
  // center, which made zooming into a detail impossible. As the image
  // geometry changes the pan is instead re-clamped by the effect below.
  useEffect(() => {
    setPicturePan({ x: 0, y: 0 })
  }, [selectedIndex, isPictureMode, fitMode])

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
  }, [fitMode, customZoomPercent, selectedImageUrl, viewerImageRef, renderedWidthRef])

  useEffect(() => {
    if (!isPictureMode) {
      return
    }

    const stage = viewerStageRef.current
    if (stage) {
      stage.scrollLeft = 0
      stage.scrollTop = 0
    }

    setPicturePan((current) => getCurrentClampedPicturePan(current.x, current.y))
  }, [isPictureMode, selectedImageUrl, viewerStageRef, getCurrentClampedPicturePan])

  return {
    fitMode,
    customZoomPercent,
    picturePan,
    changeFitMode,
    setCustomZoomPercent,
    onMouseDown: handleViewerMouseDown,
    onDoubleClick: handleViewerDoubleClick,
    onPointerDown: handleViewerPointerDown,
    onPointerMove: handleViewerPointerMove,
    onPointerUp: handleViewerPointerUp,
    onPointerCancel: handleViewerPointerUp,
  }
}
