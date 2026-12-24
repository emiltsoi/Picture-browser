import type { ImageItem, TagIndex } from '../types'
import { memo, useEffect, useRef, useState } from 'react'
import { formatFileSize, formatResolution } from '../utils/format'
import { getTagEntry } from '../utils/tags'
import { getThumbnailUrl } from '../utils/urls'

// Card height is pinned in CSS to the thumbnail height plus 8px padding top
// and bottom and 1px borders; the list adds --spacing-sm between rows.
const CARD_VERTICAL_EXTRA = 18
const ROW_GAP = 8
const OVERSCAN_ROWS = 8

interface SidebarProps {
  images: ImageItem[]
  selectedIndex: number
  onImageSelect: (index: number) => void
  thumbnailSize: { width: number; height: number }
  statusText: string
  isLoading: boolean
  // True only when the in-flight load is for a DIFFERENT folder — the
  // content on screen belongs elsewhere, so skeletons replace it. False
  // for same-folder reloads: the content stays truthful and visible.
  contentStale?: boolean
  isHidden: boolean
  tagIndex?: TagIndex | null
}

interface ThumbnailItemProps {
  image: ImageItem
  index: number
  isSelected: boolean
  thumbnailUrl: string
  onSelect: (index: number) => void
  tagIndex?: TagIndex | null
}

const ThumbnailItem = memo(function ThumbnailItem({
  image,
  index,
  isSelected,
  thumbnailUrl,
  onSelect,
  tagIndex,
}: ThumbnailItemProps) {
  const tagEntry = getTagEntry(tagIndex?.images, image.name)
  const tags = tagEntry?.tags ?? []

  return (
    <button
      className={`thumbnail-card${isSelected ? ' thumbnail-card-selected' : ''}`}
      onClick={() => onSelect(index)}
      title={image.name}
      role="option"
      aria-selected={isSelected}
      aria-label={`${image.name} - ${formatResolution(image)}`}
    >
      <img className="thumbnail-image" src={thumbnailUrl} alt={image.name} loading="lazy" />
      <div className="thumbnail-meta">
        <strong>{image.name}</strong>
        {image.metadataPending ? (
          // Streaming feedback: shimmer lines say "loading" — rendering
          // "0 B" / "Unknown" here would be lying about the file.
          <>
            <span className="skeleton skeleton-text-sm" aria-hidden="true" />
            <span className="skeleton skeleton-text-sm" aria-hidden="true" />
          </>
        ) : (
          <>
            <span>{formatResolution(image)}</span>
            <span>{formatFileSize(image.size)}</span>
          </>
        )}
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
  thumbnailSize,
  statusText,
  isLoading,
  contentStale = true,
  isHidden,
  tagIndex,
}: SidebarProps) {
  const listRef = useRef<HTMLDivElement | null>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(0)

  const rowHeight = thumbnailSize.height + CARD_VERTICAL_EXTRA
  const rowStep = rowHeight + ROW_GAP

  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const update = () => {
      setViewportHeight(list.clientHeight)
      setScrollTop(list.scrollTop)
    }
    const onScroll = () => setScrollTop(list.scrollTop)
    update()
    list.addEventListener('scroll', onScroll, { passive: true })
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    observer?.observe(list)
    return () => {
      list.removeEventListener('scroll', onScroll)
      observer?.disconnect()
    }
  }, [isHidden, isLoading])

  // Keep the selected thumbnail in view — but ONLY when the selection or
  // the layout geometry changes. Depending on scrollTop here made the
  // effect fire on every user scroll and immediately reverse it: the list
  // was impossible to scroll away from the selection. The selected card may
  // not be mounted when it's outside the virtualized window, so fall back
  // to scroll math against the list's live geometry (read, not subscribed).
  //
  // Geometry participates in the key because changing thumbnail size alters
  // rowStep/rowHeight under an unchanged selection — without it the
  // selection could sit outside the viewport after a resize. The list also
  // unmounts entirely while hidden (picture mode) or reloading; the fresh
  // element starts at scrollTop 0, so hiding invalidates the key and the
  // next visible render re-centers. One effect, so no declaration-order
  // coupling between reset and centering.
  const lastCenteredKeyRef = useRef('')
  // Skeletons, content hiding, and centering invalidation only apply when
  // the content is actually displaced — a different folder loading. A
  // same-folder reload leaves everything on screen truthful and untouched.
  const disruptContent = isLoading && contentStale
  useEffect(() => {
    if (isHidden || disruptContent) {
      lastCenteredKeyRef.current = ''
      return
    }
    const list = listRef.current
    if (!list || selectedIndex < 0) return
    const key = `${selectedIndex}:${rowStep}:${rowHeight}`
    if (key === lastCenteredKeyRef.current) return
    lastCenteredKeyRef.current = key
    const card = list.querySelector<HTMLElement>('.thumbnail-card-selected')
    if (card) {
      card.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      return
    }
    const liveScrollTop = list.scrollTop
    const liveViewportHeight = list.clientHeight
    const itemTop = selectedIndex * rowStep
    const itemBottom = itemTop + rowHeight
    if (itemTop < liveScrollTop || itemBottom > liveScrollTop + liveViewportHeight) {
      list.scrollTop = Math.max(0, itemTop - (liveViewportHeight - rowHeight) / 2)
    }
  }, [selectedIndex, rowStep, rowHeight, isHidden, disruptContent])

  if (isHidden) {
    return null
  }

  const startIndex = Math.max(0, Math.floor(scrollTop / rowStep) - OVERSCAN_ROWS)
  const endIndex = Math.min(images.length, Math.ceil((scrollTop + viewportHeight) / rowStep) + OVERSCAN_ROWS)
  const visibleImages = images.slice(startIndex, endIndex)
  // Spacer heights subtract one row gap because flex `gap` already inserts it
  // between the spacer and its adjacent card.
  const topSpacerHeight = startIndex > 0 ? startIndex * rowStep - ROW_GAP : 0
  const bottomSpacerHeight =
    endIndex < images.length ? (images.length - endIndex) * rowStep - ROW_GAP : 0

  return (
    <aside className="sidebar" role="complementary" aria-label="Image thumbnail list">
      <div className="sidebar-header">
        <span aria-live="polite">{statusText}</span>
        {isLoading ? <span>Loading...</span> : null}
      </div>
      {disruptContent ? (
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
      {/* The real list hides during loads: while a new folder scans, the
          items in it are still the PREVIOUS folder's, and showing them under
          the skeletons reads as a glitchy duplication. Streaming fill-in
          happens after isLoading flips false, so nothing is lost. */}
      <div
        ref={listRef}
        className="thumbnail-list"
        style={{
          '--thumbnail-width': `${thumbnailSize.width}px`,
          '--thumbnail-height': `${thumbnailSize.height}px`,
          visibility: disruptContent ? 'hidden' : 'visible',
        } as React.CSSProperties}
        role="listbox"
        aria-label="Thumbnails"
      >
        {topSpacerHeight > 0 ? <div style={{ height: topSpacerHeight, flexShrink: 0 }} /> : null}
        {visibleImages.map((image, index) => (
          <ThumbnailItem
            key={image.path}
            image={image}
            index={startIndex + index}
            isSelected={startIndex + index === selectedIndex}
            thumbnailUrl={getThumbnailUrl(image)}
            onSelect={onImageSelect}
            tagIndex={tagIndex}
          />
        ))}
        {bottomSpacerHeight > 0 ? <div style={{ height: bottomSpacerHeight, flexShrink: 0 }} /> : null}
      </div>
    </aside>
  )
}
