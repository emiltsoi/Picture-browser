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
    onMouseDown: vi.fn(),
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
    onMouseDown: vi.fn(),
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
    expect(img.src).toContain('pbprev:')
    expect(img.src).toContain(encodeURIComponent('/test/next.jpg'))
    vi.unstubAllGlobals()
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
    onMouseDown: vi.fn(),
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
