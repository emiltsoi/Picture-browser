import type { ImageItem, TagIndex } from '../types'
import { memo, useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { Search, X } from 'lucide-react'
import { formatFileSize, formatResolution } from '../utils/format'
import { getTagEntry } from '../utils/tags'
import { getThumbnailUrl } from '../utils/urls'

// Card height is pinned in CSS to the thumbnail height plus 8px padding top
// and bottom and 1px borders; the list adds --spacing-sm between rows.
const CARD_VERTICAL_EXTRA = 18
const ROW_GAP = 8
const OVERSCAN_ROWS = 8
const MIN_SIDEBAR_WIDTH = 220
const MAX_SIDEBAR_WIDTH = 480
const DEFAULT_SIDEBAR_WIDTH = 280

function clampSidebarWidth(value: number): number {
  return Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, Math.round(value)))
}

interface VisibleRange {
  startIndex: number
  endIndex: number
}

function computeVisibleRange(
  scrollTop: number,
  viewportHeight: number,
  rowStep: number,
  itemCount: number,
): VisibleRange {
  const startIndex = Math.max(0, Math.floor(scrollTop / rowStep) - OVERSCAN_ROWS)
  const endIndex = Math.min(itemCount, Math.ceil((scrollTop + viewportHeight) / rowStep) + OVERSCAN_ROWS)
  return { startIndex, endIndex }
}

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
  searchQuery?: string
  onSearchQueryChange?: (query: string) => void
  searchInputRef?: React.RefObject<HTMLInputElement>
  width?: number
  onResizeWidth?: (width: number) => void
  onItemContextMenu?: (image: ImageItem, event: ReactMouseEvent<HTMLButtonElement>) => void
  onItemDragStart?: (image: ImageItem) => void
}

interface ThumbnailItemProps {
  image: ImageItem
  index: number
  isSelected: boolean
  thumbnailUrl: string
  onSelect: (index: number) => void
  tagIndex?: TagIndex | null
  onContextMenu?: (image: ImageItem, event: ReactMouseEvent<HTMLButtonElement>) => void
  onDragStart?: (image: ImageItem) => void
}

const ThumbnailItem = memo(function ThumbnailItem({
  image,
  index,
  isSelected,
  thumbnailUrl,
  onSelect,
  tagIndex,
  onContextMenu,
  onDragStart,
}: ThumbnailItemProps) {
  const tagEntry = getTagEntry(tagIndex?.images, image.name)
  const tags = tagEntry?.tags ?? []

  return (
    <button
      className={`thumbnail-card${isSelected ? ' thumbnail-card-selected' : ''}`}
      onClick={() => onSelect(index)}
      onContextMenu={onContextMenu ? (event) => onContextMenu(image, event) : undefined}
      draggable={Boolean(onDragStart)}
      onDragStart={
        onDragStart
          ? (event) => {
              event.preventDefault()
              onDragStart(image)
            }
          : undefined
      }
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
          <div className="thumbnail-meta-stats">
            <span>{formatResolution(image)}</span>
            <span>{formatFileSize(image.size)}</span>
          </div>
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
  searchQuery,
  onSearchQueryChange,
  searchInputRef,
  width,
  onResizeWidth,
  onItemContextMenu,
  onItemDragStart,
}: SidebarProps) {
  const sidebarRef = useRef<HTMLElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const resizeDragRef = useRef<{ pointerId: number; startX: number; startWidth: number } | null>(null)
  const typeaheadRef = useRef('')
  const typeaheadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [typeaheadText, setTypeaheadText] = useState('')
  const rowHeight = thumbnailSize.height + CARD_VERTICAL_EXTRA
  const rowStep = rowHeight + ROW_GAP
  // Skeletons, content hiding, and centering invalidation only apply when
  // the content is actually displaced — a different folder loading. A
  // same-folder reload leaves everything on screen truthful and untouched.
  const disruptContent = isLoading && contentStale

  const [visibleRange, setVisibleRange] = useState<VisibleRange>(() =>
    computeVisibleRange(0, 0, rowStep, images.length),
  )
  const visibleRangeRef = useRef(visibleRange)
  const metricsRef = useRef({ rowStep, itemCount: images.length })

  const syncVisibleRange = useCallback(() => {
    const list = listRef.current
    if (!list) return
    const { rowStep: step, itemCount } = metricsRef.current
    const next = computeVisibleRange(list.scrollTop, list.clientHeight, step, itemCount)
    const prev = visibleRangeRef.current
    if (prev.startIndex === next.startIndex && prev.endIndex === next.endIndex) {
      return
    }
    visibleRangeRef.current = next
    setVisibleRange(next)
  }, [])

  // Keep refs and visible slice accurate when row geometry or list length changes.
  useEffect(() => {
    metricsRef.current = { rowStep, itemCount: images.length }
    if (!isHidden && !disruptContent) {
      syncVisibleRange()
    }
  }, [rowStep, images.length, isHidden, disruptContent, syncVisibleRange])

  useEffect(() => {
    if (isHidden || disruptContent) return
    const list = listRef.current
    if (!list) return
    syncVisibleRange()
    list.addEventListener('scroll', syncVisibleRange, { passive: true })
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncVisibleRange) : null
    observer?.observe(list)
    return () => {
      list.removeEventListener('scroll', syncVisibleRange)
      observer?.disconnect()
    }
  }, [isHidden, disruptContent, syncVisibleRange])

  // Keep the selected thumbnail in view — but ONLY when the selection or
  // the layout geometry changes. Depending on scroll state here made the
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

  const handleResizePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!onResizeWidth || event.button !== 0) return
      event.preventDefault()
      const measuredWidth = width ?? sidebarRef.current?.getBoundingClientRect().width ?? DEFAULT_SIDEBAR_WIDTH
      const startWidth = measuredWidth > 0 ? measuredWidth : DEFAULT_SIDEBAR_WIDTH
      resizeDragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startWidth,
      }
      event.currentTarget.setPointerCapture?.(event.pointerId)
    },
    [onResizeWidth, width],
  )

  const handleResizePointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const drag = resizeDragRef.current
      if (!drag || drag.pointerId !== event.pointerId || !onResizeWidth) return
      const nextWidth = clampSidebarWidth(drag.startWidth + (event.clientX - drag.startX))
      onResizeWidth(nextWidth)
    },
    [onResizeWidth],
  )

  const handleResizePointerEnd = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const drag = resizeDragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    try {
      event.currentTarget.releasePointerCapture?.(event.pointerId)
    } catch {
      // Ignore if pointer capture was already released.
    }
    resizeDragRef.current = null
  }, [])

  useEffect(() => {
    return () => {
      if (typeaheadTimerRef.current !== null) {
        clearTimeout(typeaheadTimerRef.current)
      }
    }
  }, [])

  const handleListKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.key.length !== 1 ||
        event.key === ' '
      ) {
        return
      }
      event.stopPropagation()

      const nextQuery = `${typeaheadRef.current}${event.key}`
      typeaheadRef.current = nextQuery
      setTypeaheadText(nextQuery)

      if (typeaheadTimerRef.current !== null) {
        clearTimeout(typeaheadTimerRef.current)
      }
      typeaheadTimerRef.current = setTimeout(() => {
        typeaheadRef.current = ''
        setTypeaheadText('')
        typeaheadTimerRef.current = null
      }, 1000)

      const normalized = nextQuery.toLowerCase()
      let matchIndex = images.findIndex((image) => image.name.toLowerCase().startsWith(normalized))
      if (matchIndex === -1) {
        matchIndex = images.findIndex((image) => image.name.toLowerCase().includes(normalized))
      }
      if (matchIndex !== -1) {
        onImageSelect(matchIndex)
      }
    },
    [images, onImageSelect],
  )

  if (isHidden) {
    return null
  }

  const startIndex = Math.min(visibleRange.startIndex, images.length)
  const endIndex = Math.min(images.length, Math.max(startIndex, visibleRange.endIndex))
  const visibleImages = images.slice(startIndex, endIndex)
  // Spacer heights subtract one row gap because flex `gap` already inserts it
  // between the spacer and its adjacent card.
  const topSpacerHeight = startIndex > 0 ? startIndex * rowStep - ROW_GAP : 0
  const bottomSpacerHeight =
    endIndex < images.length ? (images.length - endIndex) * rowStep - ROW_GAP : 0

  return (
    <aside
      ref={sidebarRef}
      className="sidebar"
      style={width ? { width: `${width}px` } : undefined}
      role="complementary"
      aria-label="Image thumbnail list"
    >
      <div className="sidebar-header">
        <div className="sidebar-header-top">
          <span className="sidebar-status" aria-live="polite">{statusText}</span>
          {typeaheadText ? (
            <span className="sidebar-typeahead-pill" role="status" aria-live="polite">
              {typeaheadText}
            </span>
          ) : null}
          {isLoading ? <span className="sidebar-loading">Loading...</span> : null}
        </div>
        {onSearchQueryChange ? (
          <div className="sidebar-search-wrap">
            <Search size={13} strokeWidth={1.75} className="sidebar-search-icon" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="text"
              className="sidebar-search-input"
              placeholder="Filter by filename…"
              value={searchQuery ?? ''}
              onChange={(event) => onSearchQueryChange(event.target.value)}
              aria-label="Filter by filename"
            />
            {searchQuery ? (
              <button
                type="button"
                className="sidebar-search-clear"
                onClick={() => onSearchQueryChange('')}
                aria-label="Clear filename filter"
                title="Clear filename filter"
              >
                <X size={13} strokeWidth={1.75} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      {disruptContent ? (
        <div
          className="thumbnail-list"
          style={{
            '--thumbnail-width': `${thumbnailSize.width}px`,
            '--thumbnail-height': `${thumbnailSize.height}px`,
          } as React.CSSProperties}
        >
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
      ) : (
        <div
          ref={listRef}
          className="thumbnail-list"
          style={{
            '--thumbnail-width': `${thumbnailSize.width}px`,
            '--thumbnail-height': `${thumbnailSize.height}px`,
          } as React.CSSProperties}
          role="listbox"
          aria-label="Thumbnails"
          onKeyDown={handleListKeyDown}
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
              onContextMenu={onItemContextMenu}
              onDragStart={onItemDragStart}
            />
          ))}
          {bottomSpacerHeight > 0 ? <div style={{ height: bottomSpacerHeight, flexShrink: 0 }} /> : null}
        </div>
      )}
      {onResizeWidth ? (
        <div
          className="sidebar-resize-handle"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          aria-valuemin={MIN_SIDEBAR_WIDTH}
          aria-valuemax={MAX_SIDEBAR_WIDTH}
          aria-valuenow={width}
          onPointerDown={handleResizePointerDown}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerEnd}
          onPointerCancel={handleResizePointerEnd}
        />
      ) : null}
    </aside>
  )
}
