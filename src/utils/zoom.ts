import type { FitMode } from '../types'

export const MIN_CUSTOM_ZOOM = 10
export const MAX_CUSTOM_ZOOM = 800
export const ZOOM_STEP = 10

export function clampZoomPercent(value: number): number {
  return Math.max(MIN_CUSTOM_ZOOM, Math.min(MAX_CUSTOM_ZOOM, Math.round(value)))
}

export function getRenderedImageSize(
  naturalImageSize: { width: number; height: number },
  fitMode: FitMode,
  customZoomPercent: number,
  viewport?: { width: number; height: number },
): { width: number; height: number } {
  const natW = naturalImageSize.width
  const natH = naturalImageSize.height

  if (natW <= 0 || natH <= 0) {
    return { width: 0, height: 0 }
  }

  const vpW = viewport?.width ?? window.innerWidth
  const vpH = viewport?.height ?? window.innerHeight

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

export function getClampedPicturePan(
  picturePan: { x: number; y: number },
  renderedSize: { width: number; height: number },
  viewport: { width: number; height: number },
): { x: number; y: number } {
  const overflowX = Math.max(0, renderedSize.width - viewport.width)
  const overflowY = Math.max(0, renderedSize.height - viewport.height)
  const maxPanX = overflowX / 2
  const maxPanY = overflowY / 2

  return {
    x: Math.max(-maxPanX, Math.min(maxPanX, picturePan.x)),
    y: Math.max(-maxPanY, Math.min(maxPanY, picturePan.y)),
  }
}

export function getDisplayZoomPercent(
  naturalImageSize: { width: number; height: number },
  fitMode: FitMode,
  customZoomPercent: number,
  isPictureMode: boolean,
  baseWidth: number,
  renderedWidth: number,
): number {
  const natW = naturalImageSize.width

  if (natW <= 0) {
    return customZoomPercent
  }

  if (isPictureMode) {
    const rendered = getRenderedImageSize(naturalImageSize, fitMode, customZoomPercent)
    return rendered.width > 0 ? clampZoomPercent((rendered.width / natW) * 100) : customZoomPercent
  }

  if (baseWidth <= 0) {
    return customZoomPercent
  }

  const actualRenderedWidth = renderedWidth > 0 ? renderedWidth : baseWidth
  if (actualRenderedWidth <= 0) {
    return customZoomPercent
  }

  return clampZoomPercent((actualRenderedWidth / baseWidth) * 100)
}
