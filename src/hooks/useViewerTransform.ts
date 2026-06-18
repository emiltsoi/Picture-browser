import { useState, useRef, useEffect } from 'react'
import type { FitMode } from '../types'

const MIN_CUSTOM_ZOOM = 10
const MAX_CUSTOM_ZOOM = 800
const ZOOM_STEP = 10

export function useViewerTransform(naturalImageSize: { width: number; height: number }) {
  const [fitMode, setFitMode] = useState<FitMode>('fit-screen')
  const [customZoomPercent, setCustomZoomPercent] = useState(100)
  const [picturePan, setPicturePan] = useState({ x: 0, y: 0 })
  const viewerImageRef = useRef<HTMLImageElement | null>(null)

  function clampZoomPercent(value: number) {
    return Math.max(MIN_CUSTOM_ZOOM, Math.min(MAX_CUSTOM_ZOOM, Math.round(value)))
  }

  function getRenderedImageSize() {
    const natW = naturalImageSize.width
    const natH = naturalImageSize.height

    if (natW <= 0 || natH <= 0) {
      return { width: 0, height: 0 }
    }

    const vpW = window.innerWidth
    const vpH = window.innerHeight

    switch (fitMode) {
      case 'fit-screen': {
        const scale = Math.min(vpW / natW, vpH / natH)
        return { width: natW * scale, height: natH * scale }
      }
      case 'fit-width':
        return { width: vpW, height: natH * (vpW / natW) }
      case 'fit-height':
        return { width: natW * (vpH / natH), height: vpH }
      case 'actual':
        return { width: natW, height: natH }
      case 'custom': {
        const scale = customZoomPercent / 100
        return { width: natW * scale, height: natH * scale }
      }
      default:
        return { width: natW, height: natH }
    }
  }

  function getClampedPicturePan(nextPanX: number, nextPanY: number) {
    const rendered = getRenderedImageSize()
    const vpW = window.innerWidth
    const vpH = window.innerHeight

    const overflowX = Math.max(0, rendered.width - vpW)
    const overflowY = Math.max(0, rendered.height - vpH)
    const maxPanX = overflowX / 2
    const maxPanY = overflowY / 2

    return {
      x: Math.max(-maxPanX, Math.min(maxPanX, nextPanX)),
      y: Math.max(-maxPanY, Math.min(maxPanY, nextPanY)),
    }
  }

  function getCurrentDisplayZoomPercent() {
    const natW = naturalImageSize.width

    if (natW <= 0) {
      return customZoomPercent
    }

    const imageElement = viewerImageRef.current
    const baseWidth = imageElement?.naturalWidth ?? natW

    if (!imageElement || baseWidth <= 0) {
      return customZoomPercent
    }

    const renderedWidth = imageElement.getBoundingClientRect().width
    if (renderedWidth <= 0) {
      return customZoomPercent
    }

    return clampZoomPercent((renderedWidth / baseWidth) * 100)
  }

  function syncCustomZoomFromCurrentDisplay() {
    setCustomZoomPercent(getCurrentDisplayZoomPercent())
  }

  function changeFitMode(nextFitMode: FitMode) {
    if (nextFitMode !== fitMode) {
      syncCustomZoomFromCurrentDisplay()
    }

    setFitMode(nextFitMode)
    setPicturePan({ x: 0, y: 0 })
  }

  useEffect(() => {
    setPicturePan({ x: 0, y: 0 })
  }, [fitMode, customZoomPercent])

  return {
    fitMode,
    setFitMode,
    customZoomPercent,
    setCustomZoomPercent,
    picturePan,
    setPicturePan,
    viewerImageRef,
    changeFitMode,
    getRenderedImageSize,
    getClampedPicturePan,
    getCurrentDisplayZoomPercent,
    clampZoomPercent,
  }
}
