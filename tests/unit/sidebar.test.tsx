import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import Sidebar from '../../src/components/Sidebar'
import type { ImageItem } from '../../src/types'

function makeImage(path: string, overrides: Partial<ImageItem> = {}): ImageItem {
  return {
    path,
    name: path.split('/').pop() ?? path,
    size: 2048,
    modifiedTime: 0,
    width: 1920,
    height: 1080,
    resolution: 1920 * 1080,
    mimeType: 'image/jpeg',
    isAnimated: false,
    ...overrides,
  }
}

function renderSidebar(images: ImageItem[]) {
  return render(
    <Sidebar
      images={images}
      selectedIndex={0}
      onImageSelect={() => {}}
      thumbnailSize={{ width: 160, height: 100 }}
      statusText="1 / 1"
      isLoading={false}
      isHidden={false}
      tagIndex={null}
    />,
  )
}

describe('Sidebar metadata streaming feedback', () => {
  it('renders real metadata once loaded', () => {
    renderSidebar([makeImage('/a/photo.jpg')])
    expect(screen.getByText('1920 × 1080')).toBeTruthy()
    expect(screen.getByText('2.0 KB')).toBeTruthy()
  })

  it('shows shimmer placeholders, not fake zeros, while metadata streams', () => {
    const { container } = renderSidebar([makeImage('/a/photo.jpg', { size: 0, width: null, height: null, resolution: null, metadataPending: true })])
    // The lie this guards against: "0 B" rendered as if it were real data
    expect(screen.queryByText('0 B')).toBeNull()
    expect(screen.queryByText('Unknown')).toBeNull()
    expect(container.querySelectorAll('.thumbnail-meta .skeleton').length).toBeGreaterThan(0)
  })
})
