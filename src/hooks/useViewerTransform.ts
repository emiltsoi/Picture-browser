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
  const [fitMode, setFitMode] = useState<FitMode>('fit-screen')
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
    (nextPanX: number, nextPanY: number) =>
      getClampedPicturePan(
        { x: nextPanX, y: nextPanY },
        getRenderedImageSize(naturalImageSize, fitMode, customZoomPercent),
        { width: window.innerWidth, height: window.innerHeight },
      ),
    [naturalImageSize, fitMode, customZoomPercent],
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

    // Gestures, not events: one navigation per accumulated threshold, so a
    // trackpad flick is one flip while a fast clicky wheel still flies.
    const direction = wheelAccumulatorRef.current.push(event.deltaY, event.timeStamp)
    if (direction > 0) {
      onNavigateNext()
    } else if (direction < 0) {
      onNavigatePrev()
    }
  }

  function handleViewerPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const stage = event.currentTarget as HTMLDivElement
    pointerStateRef.current.activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY })

    if (pointerStateRef.current.activePointers.size === 2) {
      const pointers = Array.from(pointerStateRef.current.activePointers.values())
      const dx = pointers[1].x - pointers[0].x
      const dy = pointers[1].y - pointers[0].y
      pointerStateRef.current.initialDistance = Math.sqrt(dx * dx + dy * dy)
      pointerStateRef.current.initialZoom = getCurrentDisplayZoomPercent()
      stage.setPointerCapture(event.pointerId)
    }
  }

  function handleViewerPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const pointers = pointerStateRef.current.activePointers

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

  useEffect(() => {
    setPicturePan({ x: 0, y: 0 })
  }, [selectedIndex, isPictureMode, fitMode, customZoomPercent])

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
    onPointerDown: handleViewerPointerDown,
    onPointerMove: handleViewerPointerMove,
    onPointerUp: handleViewerPointerUp,
    onPointerCancel: handleViewerPointerUp,
  }
}
