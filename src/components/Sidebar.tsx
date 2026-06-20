import type { ImageItem, TagIndex } from '../types'
import { memo } from 'react'
import { formatFileSize, formatResolution } from '../utils/format'

interface SidebarProps {
  images: ImageItem[]
  selectedIndex: number
  onImageSelect: (index: number) => void
  thumbnailUrls: Record<string, string>
  thumbnailSize: { width: number; height: number }
  statusText: string
  isLoading: boolean
  isHidden: boolean
  tagIndex?: TagIndex | null
}

interface ThumbnailItemProps {
  image: ImageItem
  index: number
  isSelected: boolean
  thumbnailUrl: string
  thumbnailSize: { width: number; height: number }
  onSelect: (index: number) => void
  tagIndex?: TagIndex | null
}

const ThumbnailItem = memo(function ThumbnailItem({
  image,
  index,
  isSelected,
  thumbnailUrl,
  thumbnailSize,
  onSelect,
  tagIndex,
}: ThumbnailItemProps) {
  const imageName = image.name.replace(/\.[^/.]+$/, '')
  const tagEntry = tagIndex?.images[imageName]
  const tags = tagEntry?.tags ?? []

  return (
    <button
      className={`thumbnail-card${isSelected ? ' thumbnail-card-selected' : ''}`}
      onClick={() => onSelect(index)}
      title={image.name}
      role="listitem"
      aria-selected={isSelected}
      aria-label={`${image.name} - ${formatResolution(image)}`}
    >
      <img className="thumbnail-image" src={thumbnailUrl} alt={image.name} loading="lazy" />
      <div className="thumbnail-meta">
        <strong>{image.name}</strong>
        <span>{formatResolution(image)}</span>
        <span>{formatFileSize(image.size)}</span>
        {tags.length > 0 && (
          <div className="thumbnail-tags">
            {tags.slice(0, 3).map((tag) => (
              <span key={tag} className="thumbnail-tag">
                {tag}
              </span>
            ))}
            {tags.length > 3 && <span className="thumbnail-tag-more">+{tags.length - 3}</span>}
          </div>
        )}
      </div>
    </button>
  )
})

export default function Sidebar({
  images,
  selectedIndex,
  onImageSelect,
  thumbnailUrls,
  thumbnailSize,
  statusText,
  isLoading,
  isHidden,
  tagIndex,
}: SidebarProps) {
  if (isHidden) {
    return null
  }

  return (
    <aside className="sidebar" role="complementary" aria-label="Image thumbnail list">
      <div className="sidebar-header">
        <span>{statusText}</span>
        {isLoading ? <span>Loading...</span> : null}
      </div>
      {isLoading ? (
        <div className="thumbnail-list" style={{
          '--thumbnail-width': `${thumbnailSize.width}px`,
          '--thumbnail-height': `${thumbnailSize.height}px`,
        } as React.CSSProperties}>
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="thumbnail-card" style={{ pointerEvents: 'none' }}>
              <div className="skeleton skeleton-thumbnail" />
              <div className="thumbnail-meta">
                <div className="skeleton skeleton-text" />
                <div className="skeleton skeleton-text-sm" />
                <div className="skeleton skeleton-text-sm" />
              </div>
            </div>
          ))}
        </div>
      ) : null}
      <div
        className="thumbnail-list"
        style={{
          '--thumbnail-width': `${thumbnailSize.width}px`,
          '--thumbnail-height': `${thumbnailSize.height}px`,
        } as React.CSSProperties}
        role="list"
        aria-label="Thumbnails"
      >
        {images.map((image, index) => (
          <ThumbnailItem
            key={image.path}
            image={image}
            index={index}
            isSelected={index === selectedIndex}
            thumbnailUrl={thumbnailUrls[image.path] ?? ''}
            thumbnailSize={thumbnailSize}
            onSelect={onImageSelect}
            tagIndex={tagIndex}
          />
        ))}
      </div>
    </aside>
  )
}
