import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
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
      curatedTags: ['nature', 'landscape'],
      images: {
        'image1': {
          tags: ['nature', 'landscape'],
        },
        'image2': {
          tags: ['portrait'],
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
})
