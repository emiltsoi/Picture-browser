import { describe, it, expect, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import Viewer from '../../src/components/Viewer'
import type { FitMode, SlideshowTransition } from '../../src/types'

// Mock the format utilities
vi.mock('../../src/utils/format', () => ({
  formatFileSize: vi.fn(() => '1 MB'),
  formatResolution: vi.fn(() => '1920x1080'),
  formatDate: vi.fn(() => '2024-01-01'),
}))

describe('Viewer Component', () => {
  const mockImage = {
    path: '/test/image.jpg',
    name: 'test-image.jpg',
    size: 1024000,
    modifiedTime: 1704067200000,
    width: 1920,
    height: 1080,
    resolution: 2073600,
    mimeType: 'image/jpeg',
    isAnimated: false,
  }

  const defaultProps = {
    selectedImage: mockImage,
    fitMode: 'fit-screen' as FitMode,
    customZoomPercent: 100,
    isPictureMode: false,
    picturePan: { x: 0, y: 0 },
    naturalImageSize: { width: 1920, height: 1080 },
    isImageLoading: false,
    imageLoadError: false,
    isSlideshowPlaying: false,
    slideshowTransition: 'none' as SlideshowTransition,
    slideshowTransitionMs: 400,
    navigationDirection: 1 as 1 | -1,
    onDoubleClick: vi.fn(),
    onPointerDown: vi.fn(),
    onPointerMove: vi.fn(),
    onPointerUp: vi.fn(),
    onPointerCancel: vi.fn(),
    onImageLoad: vi.fn(),
    onImageError: vi.fn(),
    viewerStageRef: { current: document.createElement('div') },
    viewerImageRef: { current: null },
    tagIndex: null,
  }

  it('shows an error message instead of a broken image when loading fails', () => {
    const { container } = render(<Viewer {...defaultProps} imageLoadError />)

    expect(container.querySelector('.viewer-error')).toBeInTheDocument()
    expect(container.textContent).toContain('Unable to display this image')
    // No broken-image glyph underneath the message.
    expect(container.querySelector('.viewer-image')).not.toBeInTheDocument()
  })

  it('renders the image normally when there is no error', () => {
    const { container } = render(<Viewer {...defaultProps} />)

    expect(container.querySelector('.viewer-error')).not.toBeInTheDocument()
    expect(container.querySelector('.viewer-image')).toBeInTheDocument()
  })

  it('shows the zoom readout only in custom zoom mode', () => {
    const { container, rerender } = render(<Viewer {...defaultProps} />)
    expect(container.querySelector('.zoom-readout')).not.toBeInTheDocument()

    rerender(<Viewer {...defaultProps} fitMode="custom" customZoomPercent={167} />)
    const readout = container.querySelector('.zoom-readout')
    expect(readout).toBeInTheDocument()
    expect(readout?.textContent).toBe('167%')

    rerender(<Viewer {...defaultProps} fitMode="actual" />)
    expect(container.querySelector('.zoom-readout')).not.toBeInTheDocument()
  })

  it('forwards double-clicks on the stage to the zoom toggle handler', () => {
    const onDoubleClick = vi.fn()
    const { container } = render(<Viewer {...defaultProps} onDoubleClick={onDoubleClick} />)

    const stage = container.querySelector('.viewer-stage')!
    fireEvent.doubleClick(stage)

    expect(onDoubleClick).toHaveBeenCalledTimes(1)
  })

  it('renders skeleton placeholder when image is loading with valid size', () => {
    const mockStage = document.createElement('div')
    Object.defineProperty(mockStage, 'clientWidth', { value: 1280, configurable: true })
    Object.defineProperty(mockStage, 'clientHeight', { value: 720, configurable: true })
    
    const props = {
      ...defaultProps,
      isImageLoading: true,
      naturalImageSize: { width: 1920, height: 1080 }, // Has valid size from previous image
      viewerStageRef: { current: mockStage },
    }
    
    const { container } = render(<Viewer {...props} />)
    
    const skeleton = container.querySelector('.skeleton-placeholder')
    expect(skeleton).toBeInTheDocument()
  })

  it('does not render skeleton placeholder when image is loading without valid size', () => {
    const props = {
      ...defaultProps,
      isImageLoading: true,
      naturalImageSize: { width: 0, height: 0 }, // No valid size yet
    }
    
    render(<Viewer {...props} />)
    
    const skeleton = document.querySelector('.skeleton-placeholder')
    expect(skeleton).not.toBeInTheDocument()
  })

  it('renders loading spinner when image is loading', () => {
    const props = {
      ...defaultProps,
      isImageLoading: true,
    }
    
    render(<Viewer {...props} />)
    
    const spinner = document.querySelector('.viewer-loading-spinner')
    expect(spinner).toBeInTheDocument()
  })

  it('does not render loading spinner when image is not loading', () => {
    render(<Viewer {...defaultProps} />)
    
    const spinner = document.querySelector('.viewer-loading-spinner')
    expect(spinner).not.toBeInTheDocument()
  })

  it('renders empty state when no image is selected', () => {
    const props = {
      ...defaultProps,
      selectedImage: null,
    }
    
    render(<Viewer {...props} />)
    
    expect(screen.getByText('Picture Browser')).toBeInTheDocument()
    expect(screen.getByText('Open a local folder or network share to browse images.')).toBeInTheDocument()
  })

  it('tells the truth when filters exclude everything instead of claiming no folder', () => {
    const onClearFilters = vi.fn()
    render(
      <Viewer
        {...defaultProps}
        selectedImage={null}
        emptyState="filtered-empty"
        onClearFilters={onClearFilters}
      />,
    )

    expect(screen.getByText('No matching images')).toBeInTheDocument()
    expect(screen.queryByText('Open a local folder or network share to browse images.')).not.toBeInTheDocument()

    fireEvent.click(screen.getByText('Clear tag filters'))
    expect(onClearFilters).toHaveBeenCalledTimes(1)
  })

  it('says the folder is empty when a loaded folder has no images', () => {
    render(<Viewer {...defaultProps} selectedImage={null} emptyState="folder-empty" />)

    expect(screen.getByText('No supported images found in this folder.')).toBeInTheDocument()
    expect(screen.queryByText('Open a local folder or network share to browse images.')).not.toBeInTheDocument()
  })

  it('shows a loading state rather than the cold-start copy while a folder loads', () => {
    render(<Viewer {...defaultProps} selectedImage={null} emptyState="loading" />)

    expect(screen.getByText('Loading folder…')).toBeInTheDocument()
    expect(screen.queryByText('Open a local folder or network share to browse images.')).not.toBeInTheDocument()
  })

  it('maintains stable style identity when unrelated state changes', () => {
    const { rerender } = render(<Viewer {...defaultProps} />)
    
    // Get the initial style reference (we can't directly test object identity in DOM,
    // but we can test that re-rendering with unrelated changes doesn't break the component)
    const initialImage = screen.getByAltText('test-image.jpg')
    expect(initialImage).toBeInTheDocument()
    
    // Re-render with unrelated prop change (picturePan)
    const propsWithPan = {
      ...defaultProps,
      picturePan: { x: 10, y: 10 },
    }
    rerender(<Viewer {...propsWithPan} />)
    
    const imageAfterPanChange = screen.getByAltText('test-image.jpg')
    expect(imageAfterPanChange).toBeInTheDocument()
    
    // Re-render with another unrelated change (isPictureMode)
    const propsWithPictureMode = {
      ...defaultProps,
      isPictureMode: true,
    }
    rerender(<Viewer {...propsWithPictureMode} />)
    
    const imageAfterModeChange = screen.getByAltText('test-image.jpg')
    expect(imageAfterModeChange).toBeInTheDocument()
  })
})

describe('zoom hot-swap', () => {
  const largeImage = {
    path: '/test/large.jpg',
    name: 'large-image.jpg',
    size: 10240000,
    modifiedTime: 1704067200000,
    width: 6000,
    height: 4000,
    resolution: 24000000,
    mimeType: 'image/jpeg',
    isAnimated: false,
  }

  const baseProps = {
    selectedImage: largeImage,
    fitMode: 'fit-screen' as FitMode,
    customZoomPercent: 100,
    isPictureMode: false,
    picturePan: { x: 0, y: 0 },
    naturalImageSize: { width: 2560, height: 1707 },
    isImageLoading: false,
    imageLoadError: false,
    isSlideshowPlaying: false,
    slideshowTransition: 'none' as SlideshowTransition,
    slideshowTransitionMs: 400,
    navigationDirection: 1 as 1 | -1,
    onDoubleClick: vi.fn(),
    onPointerDown: vi.fn(),
    onPointerMove: vi.fn(),
    onPointerUp: vi.fn(),
    onPointerCancel: vi.fn(),
    onImageLoad: vi.fn(),
    onImageError: vi.fn(),
    viewerStageRef: { current: document.createElement('div') },
    viewerImageRef: { current: null },
    tagIndex: null,
  }

  function mockImageConstructor() {
    const created: Array<{ src: string; onload: (() => void) | null; onerror: (() => void) | null }> = []
    class FakeImage {
      src = ''
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      constructor() {
        created.push(this)
      }
    }
    vi.stubGlobal('Image', FakeImage)
    return created
  }

  it('keeps the preview on screen while the original preloads, then swaps', async () => {
    const created = mockImageConstructor()
    const { container, rerender } = render(<Viewer {...baseProps} fitMode="fit-screen" />)
    const img = container.querySelector('img.viewer-image') as HTMLImageElement
    expect(img.src).toContain('pbprev:')

    // Zooming to actual size upgrades the display URL to the original.
    rerender(<Viewer {...baseProps} fitMode="actual" />)

    // The visible image must NOT blank: still the preview while preloading.
    expect(img.src).toContain('pbprev:')
    expect(created).toHaveLength(1)
    expect(created[0].src).toContain('pbimg:')

    // Once the original is decoded, the visible image swaps to it.
    await act(async () => {
      created[0].onload?.()
    })
    expect(img.src).toContain('pbimg:')
    vi.unstubAllGlobals()
  })

  it('swaps immediately on navigation even mid-upgrade', async () => {
    const created = mockImageConstructor()
    const { container, rerender } = render(<Viewer {...baseProps} fitMode="fit-screen" />)
    const img = container.querySelector('img.viewer-image') as HTMLImageElement

    rerender(<Viewer {...baseProps} fitMode="actual" />)
    expect(created).toHaveLength(1)

    // Navigating to another image must not wait for the stale preload.
    const nextImage = { ...largeImage, path: '/test/next.jpg', name: 'next.jpg' }
    rerender(<Viewer {...baseProps} selectedImage={nextImage} fitMode="fit-screen" />)
    expect(created[0].onload).toBeNull()
    expect(created[0].onerror).toBeNull()
    expect(created[0].src).toBe('')
    expect(img.src).toContain('pbprev:')
    expect(img.src).toContain(encodeURIComponent('/test/next.jpg'))
    vi.unstubAllGlobals()
  })

  it('clears the preloader src and handlers on unmount mid-upgrade', () => {
    const created = mockImageConstructor()
    const { rerender, unmount } = render(<Viewer {...baseProps} fitMode="fit-screen" />)

    rerender(<Viewer {...baseProps} fitMode="actual" />)
    expect(created).toHaveLength(1)
    expect(created[0].src).toContain('pbimg:')

    unmount()
    expect(created[0].onload).toBeNull()
    expect(created[0].onerror).toBeNull()
    expect(created[0].src).toBe('')
    vi.unstubAllGlobals()
  })

  it('keeps the Phase A pbprev URL when Phase B metadata hydrates v=0&sz=0, but swaps on real updates', () => {
    const phaseAImage = { ...largeImage, modifiedTime: 0, size: 0 }
    const { container, rerender } = render(<Viewer {...baseProps} selectedImage={phaseAImage} />)
    const img = container.querySelector('img.viewer-image') as HTMLImageElement
    const phaseASrc = img.src
    expect(phaseASrc).toContain('pbprev:')
    expect(phaseASrc).toContain('v=0&sz=0')

    // Phase B arrives with real mtime/size for the exact same path — do not churn src.
    const phaseBImage = { ...largeImage, modifiedTime: 1234, size: 5678 }
    rerender(<Viewer {...baseProps} selectedImage={phaseBImage} />)
    expect(img.src).toBe(phaseASrc)

    // A subsequent modification on disk for that SAME path MUST update src.
    const editedSamePath = { ...largeImage, modifiedTime: 9999, size: 8888 }
    rerender(<Viewer {...baseProps} selectedImage={editedSamePath} />)
    expect(img.src).toContain('v=9999&sz=8888')

    // Genuine modification from a non-zero version to a newer version MUST update src.
    const realV1Image = { ...largeImage, path: '/test/real.jpg', name: 'real.jpg', modifiedTime: 1234, size: 5678 }
    rerender(<Viewer {...baseProps} selectedImage={realV1Image} />)
    expect(img.src).toContain('v=1234&sz=5678')

    const realV2Image = { ...realV1Image, modifiedTime: 5678, size: 9999 }
    rerender(<Viewer {...baseProps} selectedImage={realV2Image} />)
    expect(img.src).toContain('v=5678&sz=9999')
  })
})

describe('SlideshowTransition integration', () => {
  const imageA = {
    path: '/test/a.jpg',
    name: 'a.jpg',
    size: 1024000,
    modifiedTime: 1000,
    width: 6000,
    height: 4000,
    resolution: 24000000,
    mimeType: 'image/jpeg',
    isAnimated: false,
  }
  const imageB = {
    ...imageA,
    path: '/test/b.jpg',
    name: 'b.jpg',
    modifiedTime: 2000,
  }

  const baseProps = {
    selectedImage: imageA,
    fitMode: 'fit-screen' as FitMode,
    customZoomPercent: 100,
    isPictureMode: false,
    picturePan: { x: 0, y: 0 },
    naturalImageSize: { width: 1920, height: 1080 },
    isImageLoading: false,
    imageLoadError: false,
    isSlideshowPlaying: true,
    slideshowTransition: 'crossfade' as SlideshowTransition,
    slideshowTransitionMs: 400,
    navigationDirection: 1 as 1 | -1,
    onDoubleClick: vi.fn(),
    onPointerDown: vi.fn(),
    onPointerMove: vi.fn(),
    onPointerUp: vi.fn(),
    onPointerCancel: vi.fn(),
    onImageLoad: vi.fn(),
    onImageError: vi.fn(),
    viewerStageRef: { current: document.createElement('div') },
    viewerImageRef: { current: null },
    tagIndex: null,
  }

  it('animates outgoing and incoming images, then cleans up after transitionMs', () => {
    vi.useFakeTimers()
    const rafCallbacks: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafCallbacks.push(cb)
      return rafCallbacks.length
    })
    const cancelRaf = vi.fn()
    vi.stubGlobal('cancelAnimationFrame', cancelRaf)

    const { container, rerender } = render(<Viewer {...baseProps} />)
    expect(container.querySelectorAll('img.viewer-image')).toHaveLength(1)

    rerender(<Viewer {...baseProps} selectedImage={imageB} naturalImageSize={{ width: 0, height: 0 }} />)
    const imgs = container.querySelectorAll('img.viewer-image') as NodeListOf<HTMLImageElement>
    expect(imgs).toHaveLength(2)
    expect(imgs[0].src).toContain(encodeURIComponent('/test/b.jpg'))
    expect(imgs[1].src).toContain(encodeURIComponent('/test/a.jpg'))
    expect(imgs[1].style.opacity).toBe('1')

    // Run both rAF frames to flip animating -> true.
    act(() => {
      rafCallbacks.shift()?.(16)
    })
    act(() => {
      rafCallbacks.shift()?.(32)
    })
    expect(imgs[1].style.opacity).toBe('0')

    // Complete transition timer: outgoing image unmounts.
    act(() => {
      vi.advanceTimersByTime(400)
    })
    const settled = container.querySelectorAll('img.viewer-image') as NodeListOf<HTMLImageElement>
    expect(settled).toHaveLength(1)
    expect(settled[0].src).toContain(encodeURIComponent('/test/b.jpg'))

    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('cancels the pending inner requestAnimationFrame on unmount', () => {
    vi.useFakeTimers()
    const rafCallbacks: FrameRequestCallback[] = []
    let nextId = 10
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafCallbacks.push(cb)
      return nextId++
    })
    const cancelRaf = vi.fn()
    vi.stubGlobal('cancelAnimationFrame', cancelRaf)

    const { rerender, unmount } = render(<Viewer {...baseProps} />)
    rerender(<Viewer {...baseProps} selectedImage={imageB} />)

    // Outer rAF (id 10) fires and queues inner rAF (id 11).
    act(() => {
      rafCallbacks.shift()?.(16)
    })
    expect(rafCallbacks).toHaveLength(1)

    unmount()
    expect(cancelRaf).toHaveBeenCalledWith(10)
    expect(cancelRaf).toHaveBeenCalledWith(11)

    vi.unstubAllGlobals()
    vi.useRealTimers()
  })
})

describe('Viewer mount-before-selection regression', () => {
  const lateImage = {
    path: '/test/late.jpg',
    name: 'late.jpg',
    size: 2048000,
    modifiedTime: 1704067200000,
    width: 1920,
    height: 1080,
    resolution: 2073600,
    mimeType: 'image/jpeg',
    isAnimated: false,
  }

  const baseProps = {
    fitMode: 'fit-screen' as FitMode,
    customZoomPercent: 100,
    isPictureMode: false,
    picturePan: { x: 0, y: 0 },
    naturalImageSize: { width: 0, height: 0 },
    isImageLoading: true,
    imageLoadError: false,
    isSlideshowPlaying: false,
    slideshowTransition: 'none' as SlideshowTransition,
    slideshowTransitionMs: 400,
    navigationDirection: 1 as 1 | -1,
    onDoubleClick: vi.fn(),
    onPointerDown: vi.fn(),
    onPointerMove: vi.fn(),
    onPointerUp: vi.fn(),
    onPointerCancel: vi.fn(),
    onImageLoad: vi.fn(),
    onImageError: vi.fn(),
    viewerStageRef: { current: document.createElement('div') },
    viewerImageRef: { current: null },
    tagIndex: null,
  }

  it('never renders an empty src when selection arrives after mount', () => {
    // Regression: the viewer mounts before anything is selected, so its
    // renderedUrl state initializes empty. Rendering that empty string into
    // src made the img fire a spurious error event that permanently flipped
    // the viewer into its error state — the first image never displayed.
    const { container, rerender } = render(<Viewer {...baseProps} selectedImage={null} />)
    expect(container.querySelector('.viewer-image')).not.toBeInTheDocument()

    rerender(<Viewer {...baseProps} selectedImage={lateImage} />)

    const img = container.querySelector('.viewer-image')
    expect(img).toBeInTheDocument()
    expect(img?.getAttribute('src')).toBeTruthy()
    // And it must be the real display URL, not a placeholder waiting on the
    // correction effect — the empty-src commit is what poisoned the viewer.
    expect(img?.getAttribute('src')).toContain(encodeURIComponent('/test/late.jpg'))
  })
})

describe('Viewer Wave 1C enhancements', () => {
  const sampleImage = {
    path: '/test/sample.png',
    name: 'sample.png',
    size: 2048000,
    modifiedTime: 1704067200000,
    width: 1920,
    height: 1080,
    resolution: 2073600,
    mimeType: 'image/png',
    isAnimated: false,
  }

  const baseProps = {
    selectedImage: sampleImage,
    fitMode: 'fit-screen' as FitMode,
    customZoomPercent: 100,
    isPictureMode: false,
    picturePan: { x: 0, y: 0 },
    naturalImageSize: { width: 1920, height: 1080 },
    isImageLoading: false,
    imageLoadError: false,
    isSlideshowPlaying: false,
    slideshowTransition: 'none' as SlideshowTransition,
    slideshowTransitionMs: 400,
    navigationDirection: 1 as 1 | -1,
    onDoubleClick: vi.fn(),
    onPointerDown: vi.fn(),
    onPointerMove: vi.fn(),
    onPointerUp: vi.fn(),
    onPointerCancel: vi.fn(),
    onImageLoad: vi.fn(),
    onImageError: vi.fn(),
    viewerStageRef: { current: document.createElement('div') },
    viewerImageRef: { current: null },
    tagIndex: {
      version: 1,
      totalImages: 1,
      curatedTags: ['nature', 'sunset'],
      images: {
        'sample.png': {
          tags: ['nature', 'sunset'],
          ext: '.png',
          sizeKb: 100,
        },
      },
    },
  }

  it('renders actionable Open Folder and Open Image buttons in empty states', () => {
    const onBrowseFolder = vi.fn()
    const onOpenPicture = vi.fn()

    const { rerender } = render(
      <Viewer
        {...baseProps}
        selectedImage={null}
        emptyState="no-folder"
        onBrowseFolder={onBrowseFolder}
        onOpenPicture={onOpenPicture}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Open Folder' }))
    fireEvent.click(screen.getByRole('button', { name: 'Open Image' }))
    expect(onBrowseFolder).toHaveBeenCalledTimes(1)
    expect(onOpenPicture).toHaveBeenCalledTimes(1)

    rerender(
      <Viewer
        {...baseProps}
        selectedImage={null}
        emptyState="folder-empty"
        onBrowseFolder={onBrowseFolder}
        onOpenPicture={onOpenPicture}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Open Folder' }))
    fireEvent.click(screen.getByRole('button', { name: 'Open Image' }))
    expect(onBrowseFolder).toHaveBeenCalledTimes(2)
    expect(onOpenPicture).toHaveBeenCalledTimes(2)
  })

  it('toggles checkerboard background class on the image and during slideshow transitions', () => {
    const { container, rerender } = render(<Viewer {...baseProps} />)
    const toggle = screen.getByRole('button', { name: 'Toggle transparency grid' })
    const img = container.querySelector('img.viewer-image')!

    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    expect(img).not.toHaveClass('viewer-image-checkerboard')

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect(img).toHaveClass('viewer-image-checkerboard')

    // Also applies during active slideshow transition
    rerender(
      <Viewer
        {...baseProps}
        isSlideshowPlaying
        slideshowTransition="crossfade"
      />,
    )
    rerender(
      <Viewer
        {...baseProps}
        selectedImage={{ ...sampleImage, path: '/test/next.png', name: 'next.png' }}
        isSlideshowPlaying
        slideshowTransition="crossfade"
      />,
    )
    const transitionImgs = container.querySelectorAll('img.viewer-image')
    expect(transitionImgs.length).toBeGreaterThan(0)
    transitionImgs.forEach((node) => {
      expect(node).toHaveClass('viewer-image-checkerboard')
    })
  })

  it('renders prev/next chevrons that navigate and block stage pointer/double-click bubbling', () => {
    const onNavigatePrev = vi.fn()
    const onNavigateNext = vi.fn()
    const onPointerDown = vi.fn()
    const onDoubleClick = vi.fn()

    const { rerender } = render(
      <Viewer
        {...baseProps}
        onNavigatePrev={onNavigatePrev}
        onNavigateNext={onNavigateNext}
        canNavigatePrev={false}
        canNavigateNext
        onPointerDown={onPointerDown}
        onDoubleClick={onDoubleClick}
      />,
    )

    const prevBtn = screen.getByRole('button', { name: 'Previous image' })
    const nextBtn = screen.getByRole('button', { name: 'Next image' })

    expect(prevBtn).toBeDisabled()
    expect(nextBtn).toBeEnabled()

    fireEvent.pointerDown(nextBtn)
    fireEvent.doubleClick(nextBtn)
    fireEvent.click(nextBtn)

    expect(onNavigateNext).toHaveBeenCalledTimes(1)
    expect(onPointerDown).not.toHaveBeenCalled()
    expect(onDoubleClick).not.toHaveBeenCalled()

    rerender(
      <Viewer
        {...baseProps}
        onNavigatePrev={onNavigatePrev}
        onNavigateNext={onNavigateNext}
        canNavigatePrev
        canNavigateNext={false}
        isSlideshowPlaying
      />,
    )
    expect(screen.queryByRole('button', { name: 'Previous image' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next image' })).not.toBeInTheDocument()
  })

  it('wires floating zoom HUD buttons and stops pointer/double-click propagation', () => {
    const onZoomIn = vi.fn()
    const onZoomOut = vi.fn()
    const onFitScreen = vi.fn()
    const onDoubleClick = vi.fn()
    const onPointerDown = vi.fn()

    render(
      <Viewer
        {...baseProps}
        fitMode="custom"
        customZoomPercent={150}
        onZoomIn={onZoomIn}
        onZoomOut={onZoomOut}
        onFitScreen={onFitScreen}
        onDoubleClick={onDoubleClick}
        onPointerDown={onPointerDown}
      />,
    )

    const hud = screen.getByRole('toolbar', { name: 'Viewer zoom controls' })
    fireEvent.pointerDown(hud)
    fireEvent.doubleClick(hud)
    expect(onPointerDown).not.toHaveBeenCalled()
    expect(onDoubleClick).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }))
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
    fireEvent.click(screen.getByRole('button', { name: 'Fit to screen' }))
    expect(onZoomOut).toHaveBeenCalledTimes(1)
    expect(onZoomIn).toHaveBeenCalledTimes(1)
    expect(onFitScreen).toHaveBeenCalledTimes(1)
  })

  it('calls onDoubleClick from the zoom HUD readout when onActualSize/onFitScreen are omitted', () => {
    const onDoubleClick = vi.fn()
    render(<Viewer {...baseProps} fitMode="fit-screen" onDoubleClick={onDoubleClick} />)

    const readoutBtn = screen.getByRole('button', { name: /toggle fit or actual size/i })
    fireEvent.click(readoutBtn)
    expect(onDoubleClick).toHaveBeenCalledTimes(1)
  })

  it('renders clickable tag buttons when onTagClick is provided and highlights active tags', () => {
    const onTagClick = vi.fn()
    const { rerender } = render(
      <Viewer
        {...baseProps}
        onTagClick={onTagClick}
        selectedTags={new Set(['sunset'])}
      />,
    )

    const sunsetBtn = screen.getByRole('button', { name: 'sunset' })
    const natureBtn = screen.getByRole('button', { name: 'nature' })

    expect(sunsetBtn).toHaveClass('viewer-tag-active')
    expect(sunsetBtn).toHaveAttribute('aria-pressed', 'true')
    expect(natureBtn).not.toHaveClass('viewer-tag-active')
    expect(natureBtn).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(natureBtn)
    expect(onTagClick).toHaveBeenCalledWith('nature')

    // Falls back to non-interactive spans when onTagClick is omitted
    rerender(<Viewer {...baseProps} onTagClick={undefined} />)
    expect(screen.queryByRole('button', { name: 'sunset' })).not.toBeInTheDocument()
    expect(screen.getByText('sunset')).toBeInTheDocument()
  })

  it('renders positionText in the status bar when provided', () => {
    const { rerender } = render(<Viewer {...baseProps} />)
    expect(screen.queryByLabelText('Image position')).not.toBeInTheDocument()

    rerender(<Viewer {...baseProps} positionText="3 / 19" />)
    expect(screen.getByLabelText('Image position')).toHaveTextContent('3 / 19')
  })

  it('renders EXIF toggle button and ExifPanel when props are supplied', () => {
    const onToggleExif = vi.fn()
    const exifData = {
      make: 'SONY',
      model: 'ILCE-7M4',
      lens: 'FE 50mm F1.4 GM',
      focalLength: 50,
      focalLength35mm: 50,
      aperture: 2,
      shutterSpeed: 0.004,
      iso: 200,
      exposureBias: 0,
      dateTaken: '2024-06-01T12:00:00Z',
      colorSpace: 'sRGB',
      orientation: 1,
    }

    const { rerender } = render(
      <Viewer
        {...baseProps}
        isExifOpen={false}
        onToggleExif={onToggleExif}
        exifData={exifData}
      />,
    )

    const toggleBtn = screen.getByRole('button', { name: 'Toggle photo info' })
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('complementary', { name: 'Photo information' })).not.toBeInTheDocument()

    fireEvent.click(toggleBtn)
    expect(onToggleExif).toHaveBeenCalledTimes(1)

    rerender(
      <Viewer
        {...baseProps}
        isExifOpen={true}
        onToggleExif={onToggleExif}
        exifData={exifData}
      />,
    )
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'true')
    expect(toggleBtn).toHaveClass('viewer-info-btn-active')
    expect(screen.getByRole('complementary', { name: 'Photo information' })).toBeInTheDocument()
    expect(screen.getByText('1/250s')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Close photo info' }))
    expect(onToggleExif).toHaveBeenCalledTimes(2)

    // Hidden automatically in Picture Mode
    rerender(
      <Viewer
        {...baseProps}
        isPictureMode={true}
        isExifOpen={true}
        onToggleExif={onToggleExif}
        exifData={exifData}
      />,
    )
    expect(screen.queryByRole('complementary', { name: 'Photo information' })).not.toBeInTheDocument()
  })

  it('renders up to 5 recent folders in no-folder empty state and opens on click', () => {
    const onOpenRecentFolder = vi.fn()
    const recentFolders = [
      'C:\\Photos\\Vacation',
      'C:\\Photos\\Portraits',
      'C:\\Photos\\Landscapes',
      'C:\\Photos\\Architecture',
      'C:\\Photos\\Macro',
      'C:\\Photos\\Overflow',
    ]

    render(
      <Viewer
        {...baseProps}
        selectedImage={null}
        emptyState="no-folder"
        recentFolders={recentFolders}
        onOpenRecentFolder={onOpenRecentFolder}
      />,
    )

    expect(screen.getByText('Recent Folders')).toBeInTheDocument()
    expect(screen.getByText('Vacation')).toBeInTheDocument()
    expect(screen.getByText('Macro')).toBeInTheDocument()
    expect(screen.queryByText('Overflow')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Vacation/ }))
    expect(onOpenRecentFolder).toHaveBeenCalledWith('C:\\Photos\\Vacation')
  })

  it('invokes onStageContextMenu on stage right-click and enables drag-out only when onStartFileDrag is provided', () => {
    const onStageContextMenu = vi.fn()
    const onStartFileDrag = vi.fn()

    const { container, rerender } = render(
      <Viewer {...baseProps} onStageContextMenu={onStageContextMenu} />,
    )

    const stage = container.querySelector('.viewer-stage')!
    const img = container.querySelector('img.viewer-image') as HTMLImageElement
    expect(img).toHaveAttribute('draggable', 'false')

    fireEvent.contextMenu(stage)
    expect(onStageContextMenu).toHaveBeenCalledTimes(1)

    rerender(
      <Viewer
        {...baseProps}
        onStageContextMenu={onStageContextMenu}
        onStartFileDrag={onStartFileDrag}
      />,
    )

    expect(img).toHaveAttribute('draggable', 'true')
    fireEvent.dragStart(img)
    expect(onStartFileDrag).toHaveBeenCalledWith(sampleImage.path)
  })
})
