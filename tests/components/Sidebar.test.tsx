import { describe, it, expect, vi } from 'vitest'
import { createRef, Profiler } from 'react'
import { render, screen, act, fireEvent } from '@testing-library/react'
import Sidebar from '../../src/components/Sidebar'
import type { ImageItem, TagIndex } from '../../src/types'

// Mock the format utilities
vi.mock('../../src/utils/format', () => ({
  formatFileSize: vi.fn(() => '1 MB'),
  formatResolution: vi.fn(() => '1920x1080'),
}))

describe('Sidebar Component', () => {
  const mockImages: ImageItem[] = [
    {
      path: '/test/image1.jpg',
      name: 'image1.jpg',
      size: 1024000,
      modifiedTime: 1704067200000,
      width: 1920,
      height: 1080,
      resolution: 2073600,
      mimeType: 'image/jpeg',
      isAnimated: false,
    },
    {
      path: '/test/image2.jpg',
      name: 'image2.jpg',
      size: 2048000,
      modifiedTime: 1704067200000,
      width: 1280,
      height: 720,
      resolution: 921600,
      mimeType: 'image/jpeg',
      isAnimated: false,
    },
  ]

  const defaultProps = {
    images: mockImages,
    selectedIndex: 0,
    onImageSelect: vi.fn(),
    thumbnailSize: { width: 96, height: 72 },
    statusText: '1 / 2',
    isLoading: false,
    isHidden: false,
    tagIndex: null,
  }

  it('renders thumbnail list', () => {
    render(<Sidebar {...defaultProps} />)
    
    expect(screen.getByText('image1.jpg')).toBeInTheDocument()
    expect(screen.getByText('image2.jpg')).toBeInTheDocument()
  })

  it('calls onImageSelect when thumbnail is clicked', () => {
    const mockOnSelect = vi.fn()
    const props = {
      ...defaultProps,
      onImageSelect: mockOnSelect,
    }
    
    render(<Sidebar {...props} />)
    
    const firstThumbnail = screen.getByText('image1.jpg').closest('button')
    firstThumbnail?.click()
    
    expect(mockOnSelect).toHaveBeenCalledWith(0)
  })

  it('does not render when hidden', () => {
    const props = {
      ...defaultProps,
      isHidden: true,
    }
    
    const { container } = render(<Sidebar {...props} />)
    
    expect(container.querySelector('.sidebar')).not.toBeInTheDocument()
  })

  it('renders loading skeleton when loading', () => {
    const props = {
      ...defaultProps,
      isLoading: true,
    }
    
    render(<Sidebar {...props} />)
    
    expect(screen.getByText('Loading...')).toBeInTheDocument()
    const skeletons = document.querySelectorAll('.skeleton-thumbnail')
    expect(skeletons.length).toBe(8)
  })

  it('displays tags when tagIndex is provided', () => {
    const mockTagIndex: TagIndex = {
      version: 1,
      totalImages: 2,
      curatedTags: ['nature', 'landscape'],
      images: {
        'image1': {
          tags: ['nature', 'landscape'], ext: '.jpg', sizeKb: 100,
        },
        'image2': {
          tags: ['portrait'], ext: '.jpg', sizeKb: 100,
        },
      },
    }
    
    const props = {
      ...defaultProps,
      tagIndex: mockTagIndex,
    }
    
    render(<Sidebar {...props} />)
    
    expect(screen.getByText('nature')).toBeInTheDocument()
    expect(screen.getByText('landscape')).toBeInTheDocument()
  })

  it('maintains stable callback for onImageSelect', () => {
    const { rerender } = render(<Sidebar {...defaultProps} />)
    
    // Re-render with different selectedIndex (unrelated change)
    const propsWithDifferentIndex = {
      ...defaultProps,
      selectedIndex: 1,
    }
    rerender(<Sidebar {...propsWithDifferentIndex} />)
    
    // The component should still work correctly
    const secondThumbnail = screen.getByText('image2.jpg').closest('button')
    secondThumbnail?.click()
    
    expect(defaultProps.onImageSelect).toHaveBeenCalledWith(1)
  })

  it('does not reverse user scrolls — re-centers only when selection changes', () => {
    // Regression: the keep-in-view effect used to depend on scroll state,
    // so any scroll that moved the selection out of view was instantly
    // undone — the list was impossible to scroll manually.
    const manyImages: ImageItem[] = Array.from({ length: 100 }, (_, i) => ({
      path: `/test/img${i}.jpg`,
      name: `img${i}.jpg`,
      size: 1024000,
      modifiedTime: 1704067200000,
      width: 1920,
      height: 1080,
      resolution: 2073600,
      mimeType: 'image/jpeg',
      isAnimated: false,
    }))
    const { container, rerender } = render(
      <Sidebar {...defaultProps} images={manyImages} selectedIndex={0} />,
    )
    const list = container.querySelector('.thumbnail-list') as HTMLElement
    expect(list).toBeTruthy()

    // Simulate the user scrolling far away from the selection.
    list.scrollTop = 5000
    list.dispatchEvent(new Event('scroll'))

    // The scroll position must survive — it is the user's, not the app's.
    expect(list.scrollTop).toBe(5000)

    // Positive control: a selection change far away DOES re-center.
    rerender(<Sidebar {...defaultProps} images={manyImages} selectedIndex={0} />)
    list.scrollTop = 0
    list.dispatchEvent(new Event('scroll'))
    rerender(<Sidebar {...defaultProps} images={manyImages} selectedIndex={60} />)
    // happy-dom has no layout, so the mounted-card path can't run — the
    // fallback math assigns scrollTop toward the selection instead.
    expect(list.scrollTop).toBeGreaterThan(0)
  })

  it('re-centers when thumbnail geometry changes under an unchanged selection', () => {
    // Changing thumbnail size alters rowStep/rowHeight, so the selected
    // card's pixel position moves even though selectedIndex is the same.
    // Keying the centering memo on the index alone stranded the selection
    // outside the viewport after a size change.
    const manyImages: ImageItem[] = Array.from({ length: 100 }, (_, i) => ({
      path: `/test/img${i}.jpg`,
      name: `img${i}.jpg`,
      size: 1024000,
      modifiedTime: 1704067200000,
      width: 1920,
      height: 1080,
      resolution: 2073600,
      mimeType: 'image/jpeg',
      isAnimated: false,
    }))
    const { container, rerender } = render(
      <Sidebar {...defaultProps} images={manyImages} selectedIndex={60} />,
    )
    const list = container.querySelector('.thumbnail-list') as HTMLElement

    // Centering already happened for the initial geometry — reset the key
    // baseline by scrolling manually (user scroll survives, per above).
    list.scrollTop = 0
    list.dispatchEvent(new Event('scroll'))
    expect(list.scrollTop).toBe(0)

    // A size change must re-center even though the selection never moved.
    rerender(
      <Sidebar
        {...defaultProps}
        images={manyImages}
        selectedIndex={60}
        thumbnailSize={{ width: 192, height: 144 }}
      />,
    )
    expect(list.scrollTop).toBeGreaterThan(0)
  })

  it('mounts only the skeleton list when content is stale and loading', () => {
    const { container } = render(
      <Sidebar {...defaultProps} isLoading={true} contentStale={true} />,
    )

    expect(container.querySelectorAll('.thumbnail-list')).toHaveLength(1)
    expect(container.querySelectorAll('.skeleton-thumbnail')).toHaveLength(8)
    expect(screen.queryByText('image1.jpg')).not.toBeInTheDocument()
  })

  it('does not re-render when scrolling within the same virtualized row window', () => {
    const manyImages: ImageItem[] = Array.from({ length: 100 }, (_, i) => ({
      path: `/test/img${i}.jpg`,
      name: `img${i}.jpg`,
      size: 1024000,
      modifiedTime: 1704067200000,
      width: 1920,
      height: 1080,
      resolution: 2073600,
      mimeType: 'image/jpeg',
      isAnimated: false,
    }))
    const onRender = vi.fn()
    const { container } = render(
      <Profiler id="sidebar" onRender={onRender}>
        <Sidebar {...defaultProps} images={manyImages} selectedIndex={0} />
      </Profiler>,
    )
    const list = container.querySelector('.thumbnail-list') as HTMLElement
    expect(list).toBeTruthy()
    Object.defineProperty(list, 'clientHeight', { value: 500, configurable: true })

    // Move off the exact row boundary (scrollTop = 0) into row 0 (10px):
    // with rowStep = 98 and viewportHeight = 500, rows [0, 14) are visible
    // for every scrollTop in (0, 88].
    act(() => {
      list.scrollTop = 10
      list.dispatchEvent(new Event('scroll'))
    })
    const rendersAtWindowStart = onRender.mock.calls.length

    act(() => {
      list.scrollTop = 40
      list.dispatchEvent(new Event('scroll'))
    })
    act(() => {
      list.scrollTop = 70
      list.dispatchEvent(new Event('scroll'))
    })
    expect(onRender.mock.calls.length).toBe(rendersAtWindowStart)

    // Positive control: scrolling well past a row boundary updates the window and re-renders.
    act(() => {
      list.scrollTop = 2000
      list.dispatchEvent(new Event('scroll'))
    })
    expect(onRender.mock.calls.length).toBeGreaterThan(rendersAtWindowStart)
  })

  it('renders filename search input and clear button when search props are provided', () => {
    const onSearchQueryChange = vi.fn()
    const { rerender } = render(
      <Sidebar {...defaultProps} searchQuery="" onSearchQueryChange={onSearchQueryChange} />,
    )

    const input = screen.getByRole('textbox', { name: 'Filter by filename' })
    expect(input).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear filename filter' })).not.toBeInTheDocument()

    fireEvent.change(input, { target: { value: 'image1' } })
    expect(onSearchQueryChange).toHaveBeenCalledWith('image1')

    rerender(
      <Sidebar {...defaultProps} searchQuery="image1" onSearchQueryChange={onSearchQueryChange} />,
    )
    const clearButton = screen.getByRole('button', { name: 'Clear filename filter' })
    fireEvent.click(clearButton)
    expect(onSearchQueryChange).toHaveBeenCalledWith('')
  })

  it('omits filename search input and resize handle when callbacks are not provided', () => {
    render(<Sidebar {...defaultProps} />)
    expect(screen.queryByRole('textbox', { name: 'Filter by filename' })).not.toBeInTheDocument()
    expect(screen.queryByRole('separator', { name: 'Resize sidebar' })).not.toBeInTheDocument()
  })

  it('groups resolution and file size inside .thumbnail-meta-stats', () => {
    const { container } = render(<Sidebar {...defaultProps} />)
    const statsGroups = container.querySelectorAll('.thumbnail-meta-stats')
    expect(statsGroups).toHaveLength(2)
    expect(statsGroups[0]).toHaveTextContent('1920x1080')
    expect(statsGroups[0]).toHaveTextContent('1 MB')
  })

  it('clamps drag-to-resize sidebar width between 220 and 480 pixels', () => {
    const onResizeWidth = vi.fn()
    const { container } = render(
      <Sidebar {...defaultProps} width={300} onResizeWidth={onResizeWidth} />,
    )

    const aside = container.querySelector('.sidebar') as HTMLElement
    expect(aside.style.width).toBe('300px')

    const handle = screen.getByRole('separator', { name: 'Resize sidebar' })
    expect(handle).toHaveAttribute('aria-valuemin', '220')
    expect(handle).toHaveAttribute('aria-valuemax', '480')
    expect(handle).toHaveAttribute('aria-valuenow', '300')

    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientX: 300 })
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 350 })
    expect(onResizeWidth).toHaveBeenLastCalledWith(350)

    // Lower clamp
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 50 })
    expect(onResizeWidth).toHaveBeenLastCalledWith(220)

    // Upper clamp
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 900 })
    expect(onResizeWidth).toHaveBeenLastCalledWith(480)

    // Ignored after pointerUp
    onResizeWidth.mockClear()
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 900 })
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 400 })
    expect(onResizeWidth).not.toHaveBeenCalled()
  })

  it('forwards searchInputRef to the filename filter input', () => {
    const ref = createRef<HTMLInputElement>()
    render(
      <Sidebar
        {...defaultProps}
        searchQuery=""
        onSearchQueryChange={vi.fn()}
        searchInputRef={ref}
      />,
    )

    const input = screen.getByRole('textbox', { name: 'Filter by filename' })
    expect(ref.current).toBe(input)
  })

  it('jumps to matching image via sidebar-focused typeahead, stops propagation, and auto-clears', () => {
    vi.useFakeTimers()
    const onImageSelect = vi.fn()
    const onParentKeyDown = vi.fn()
    const images: ImageItem[] = [
      { ...mockImages[0], path: '/test/alpha.jpg', name: 'alpha.jpg' },
      { ...mockImages[1], path: '/test/forest_01.jpg', name: 'forest_01.jpg' },
      { ...mockImages[1], path: '/test/portrait_02.jpg', name: 'portrait_02.jpg' },
      { ...mockImages[1], path: '/test/sunset_99.jpg', name: 'sunset_99.jpg' },
    ]

    render(
      <div onKeyDown={onParentKeyDown}>
        <Sidebar {...defaultProps} images={images} onImageSelect={onImageSelect} />
      </div>,
    )

    const listbox = screen.getByRole('listbox', { name: 'Thumbnails' })

    // Typing 'f' and 'p' must jump and NOT bubble to global shortcut handlers.
    fireEvent.keyDown(listbox, { key: 'f' })
    expect(onImageSelect).toHaveBeenLastCalledWith(1)
    expect(onParentKeyDown).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('f')

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    // 'p' jumps to portrait_02.jpg without firing parent handler
    fireEvent.keyDown(listbox, { key: 'p' })
    expect(onImageSelect).toHaveBeenLastCalledWith(2)
    expect(onParentKeyDown).not.toHaveBeenCalled()

    // Multi-char accumulation resets after 1s
    act(() => {
      vi.advanceTimersByTime(1000)
    })

    // Substring fallback when no prefix matches
    fireEvent.keyDown(listbox, { key: '9' })
    fireEvent.keyDown(listbox, { key: '9' })
    expect(screen.getByRole('status')).toHaveTextContent('99')
    expect(onImageSelect).toHaveBeenLastCalledWith(3)

    // Ctrl+f and Space are ignored by typeahead and still propagate
    fireEvent.keyDown(listbox, { key: 'f', ctrlKey: true })
    fireEvent.keyDown(listbox, { key: ' ' })
    expect(onParentKeyDown).toHaveBeenCalledTimes(2)

    vi.useRealTimers()
  })

  it('invokes onItemContextMenu with the right-clicked ImageItem and supports optional drag-out', () => {
    const onItemContextMenu = vi.fn()
    const onItemDragStart = vi.fn()

    const { rerender } = render(
      <Sidebar {...defaultProps} onItemContextMenu={onItemContextMenu} />,
    )

    const secondCard = screen.getByText('image2.jpg').closest('button')!
    expect(secondCard).toHaveAttribute('draggable', 'false')

    fireEvent.contextMenu(secondCard)
    expect(onItemContextMenu).toHaveBeenCalledTimes(1)
    expect(onItemContextMenu.mock.calls[0][0]).toEqual(mockImages[1])

    rerender(
      <Sidebar
        {...defaultProps}
        onItemContextMenu={onItemContextMenu}
        onItemDragStart={onItemDragStart}
      />,
    )

    expect(secondCard).toHaveAttribute('draggable', 'true')
    fireEvent.dragStart(secondCard)
    expect(onItemDragStart).toHaveBeenCalledWith(mockImages[1])
  })
})
