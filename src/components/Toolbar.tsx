import { memo, useEffect, useRef, useState } from 'react'
import {
  ArrowDownWideNarrow,
  ArrowRight,
  ArrowUpNarrowWide,
  FolderOpen,
  HelpCircle,
  History,
  Image as ImageIcon,
  Info,
  Maximize2,
  Minimize2,
  Monitor,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  SlidersHorizontal,
  Tags,
} from 'lucide-react'
import type { SortField, SortDirection, FitMode } from '../types'
import {
  MIN_CUSTOM_ZOOM,
  MAX_CUSTOM_ZOOM,
  ZOOM_STEP,
  clampZoomPercent,
} from '../utils/zoom'

export type ThemeName = 'obsidian' | 'darkroom' | 'midgray'

interface ToolbarProps {
  directoryPath: string
  onDirectoryPathChange: (path: string) => void
  onOpen: () => void
  onBrowse: () => void
  onOpenPicture: () => void
  onRefresh: () => void
  sortField: SortField
  onSortFieldChange: (field: SortField) => void
  sortDirection: SortDirection
  onSortDirectionChange: (direction: SortDirection) => void
  fitMode: FitMode
  onFitModeChange: (mode: FitMode) => void
  thumbnailSize: { width: number; height: number }
  onThumbnailSizeChange: (size: { width: number; height: number }) => void
  customZoomPercent: number
  onCustomZoomPercentChange: (percent: number) => void
  isFullscreen: boolean
  onToggleFullscreen: () => void
  isPictureMode: boolean
  onTogglePictureMode: () => void
  onShowHelp: () => void
  onShowSlideshowConfig: () => void
  hasTagIndex: boolean
  activeTagCount: number
  onShowTagFilter: () => void
  isLoading: boolean
  hasSelectedImage: boolean
  isHidden: boolean
  theme?: ThemeName
  onThemeChange?: (theme: ThemeName) => void
  isSidebarCollapsed?: boolean
  onToggleSidebar?: () => void
  isExifOpen?: boolean
  onToggleExif?: () => void
  recentFolders?: string[]
  onOpenRecentFolder?: (dir: string) => void
}

function getFolderName(dirPath: string): string {
  const trimmed = dirPath.replace(/[\\/]+$/, '')
  if (!trimmed) return dirPath
  const normalized = trimmed.replace(/\\/g, '/')
  const lastSlash = normalized.lastIndexOf('/')
  return lastSlash >= 0 ? normalized.slice(lastSlash + 1) : normalized
}

const sortOptions: Array<{ value: SortField; label: string }> = [
  { value: 'name', label: 'Name' },
  { value: 'size', label: 'File Size' },
  { value: 'resolution', label: 'Resolution' },
  { value: 'modified', label: 'Modified Date' },
]

const fitOptions: Array<{ value: FitMode; label: string }> = [
  { value: 'actual', label: 'Actual Size' },
  { value: 'fit-width', label: 'Fit Width' },
  { value: 'fit-height', label: 'Fit Height' },
  { value: 'fit-screen', label: 'Fit Screen' },
  { value: 'custom', label: 'Custom Size' },
]

const THEME_CYCLE: ThemeName[] = ['obsidian', 'darkroom', 'midgray']

const THEME_LABELS: Record<ThemeName, string> = {
  obsidian: 'Obsidian',
  darkroom: 'Darkroom',
  midgray: 'Mid Gray',
}

function getNextTheme(current: ThemeName): ThemeName {
  const index = THEME_CYCLE.indexOf(current)
  return THEME_CYCLE[(index + 1) % THEME_CYCLE.length]
}

function Toolbar({
  directoryPath,
  onDirectoryPathChange,
  onOpen,
  onBrowse,
  onOpenPicture,
  onRefresh,
  sortField,
  onSortFieldChange,
  sortDirection,
  onSortDirectionChange,
  fitMode,
  onFitModeChange,
  thumbnailSize,
  onThumbnailSizeChange,
  customZoomPercent,
  onCustomZoomPercentChange,
  isFullscreen,
  onToggleFullscreen,
  isPictureMode,
  onTogglePictureMode,
  onShowHelp,
  onShowSlideshowConfig,
  hasTagIndex,
  activeTagCount,
  onShowTagFilter,
  isLoading,
  hasSelectedImage,
  isHidden,
  theme = 'obsidian',
  onThemeChange,
  isSidebarCollapsed = false,
  onToggleSidebar,
  isExifOpen = false,
  onToggleExif,
  recentFolders,
  onOpenRecentFolder,
}: ToolbarProps) {
  const [isRecentOpen, setIsRecentOpen] = useState(false)
  const pathBarRef = useRef<HTMLDivElement>(null)
  const hasRecentFolders = Boolean(recentFolders && recentFolders.length > 0 && onOpenRecentFolder)

  useEffect(() => {
    if (!isRecentOpen) return

    const handlePointerOutside = (event: MouseEvent | PointerEvent) => {
      if (pathBarRef.current && !pathBarRef.current.contains(event.target as Node)) {
        setIsRecentOpen(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setIsRecentOpen(false)
      }
    }

    document.addEventListener('mousedown', handlePointerOutside)
    document.addEventListener('pointerdown', handlePointerOutside)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('mousedown', handlePointerOutside)
      document.removeEventListener('pointerdown', handlePointerOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isRecentOpen])

  useEffect(() => {
    if (!hasRecentFolders && isRecentOpen) {
      setIsRecentOpen(false)
    }
  }, [hasRecentFolders, isRecentOpen])

  if (isHidden) {
    return null
  }

  const sortDirectionLabel = `Sorted ${sortDirection === 'asc' ? 'ascending' : 'descending'} — click to reverse`
  const nextTheme = getNextTheme(theme)

  return (
    <header className="toolbar">
      {onToggleSidebar ? (
        <button
          type="button"
          className="toolbar-button toolbar-button-secondary toolbar-icon-button"
          onClick={onToggleSidebar}
          aria-label="Toggle sidebar"
          title="Toggle sidebar"
          aria-pressed={!isSidebarCollapsed}
        >
          {isSidebarCollapsed ? (
            <PanelLeftOpen size={16} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <PanelLeftClose size={16} strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>
      ) : null}

      <div ref={pathBarRef} className="toolbar-path-bar">
        <input
          className="path-input"
          value={directoryPath}
          onChange={(event) => onDirectoryPathChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              onOpen()
            }
          }}
          placeholder="Enter folder path or drop a folder here…"
          aria-label="Folder path"
        />
        <div className="toolbar-path-actions">
          {hasRecentFolders ? (
            <button
              type="button"
              className={`toolbar-path-btn${isRecentOpen ? ' toolbar-path-btn-active' : ''}`}
              onClick={() => setIsRecentOpen((prev) => !prev)}
              disabled={isLoading}
              aria-label="Recent folders"
              title="Recent folders"
              aria-expanded={isRecentOpen}
            >
              <History size={15} strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            className="toolbar-path-btn"
            onClick={onOpen}
            disabled={isLoading}
            aria-label="Open folder"
            title="Open typed path (Enter)"
          >
            <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="toolbar-path-btn"
            onClick={onBrowse}
            disabled={isLoading}
            aria-label="Browse folder"
            title="Browse folder…"
          >
            <FolderOpen size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="toolbar-path-btn"
            onClick={onOpenPicture}
            disabled={isLoading}
            aria-label="Open picture"
            title="Open image file…"
          >
            <ImageIcon size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="toolbar-path-btn"
            onClick={onRefresh}
            disabled={isLoading || !directoryPath.trim()}
            aria-label="Refresh folder"
            title="Rescan current folder"
          >
            <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        {hasRecentFolders && isRecentOpen ? (
          <div className="recent-folders-popover" role="menu" aria-label="Recent folders">
            <div className="recent-folders-header">Recent Folders</div>
            {recentFolders!.map((dir) => (
              <button
                key={dir}
                type="button"
                className="recent-folder-item"
                role="menuitem"
                title={dir}
                onClick={() => {
                  setIsRecentOpen(false)
                  onOpenRecentFolder!(dir)
                }}
              >
                <span className="recent-folder-name">{getFolderName(dir)}</span>
                <span className="recent-folder-path">{dir}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="toolbar-separator" aria-hidden="true" />

      <div className="toolbar-controls">
        <div className="toolbar-group">
          <select
            className="toolbar-select"
            value={sortField}
            onChange={(event) => onSortFieldChange(event.target.value as SortField)}
            aria-label="Sort by"
            title="Sort by"
          >
            {sortOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="toolbar-button toolbar-button-secondary toolbar-icon-button"
            onClick={() => onSortDirectionChange(sortDirection === 'asc' ? 'desc' : 'asc')}
            aria-label={sortDirectionLabel}
            title={sortDirectionLabel}
          >
            {sortDirection === 'asc' ? (
              <ArrowUpNarrowWide size={16} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <ArrowDownWideNarrow size={16} strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="toolbar-group">
          <select
            className="toolbar-select"
            value={fitMode}
            onChange={(event) => onFitModeChange(event.target.value as FitMode)}
            aria-label="Fit mode"
            title="Fit mode"
          >
            {fitOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            className="toolbar-select"
            value={`${thumbnailSize.width}x${thumbnailSize.height}`}
            onChange={(event) => {
              const [w, h] = event.target.value.split('x').map(Number)
              onThumbnailSizeChange({ width: w, height: h })
            }}
            aria-label="Thumbnail size"
            title="Thumbnail size"
          >
            <option value="64x48">Small</option>
            <option value="96x72">Medium</option>
            <option value="128x96">Large</option>
            <option value="192x144">Extra Large</option>
          </select>
          {fitMode === 'custom' ? (
            <label className="control-group control-group-zoom">
              <input
                className="zoom-input"
                type="number"
                min={MIN_CUSTOM_ZOOM}
                max={MAX_CUSTOM_ZOOM}
                step={ZOOM_STEP}
                value={customZoomPercent}
                onChange={(event) => onCustomZoomPercentChange(clampZoomPercent(Number(event.target.value) || 100))}
                aria-label="Custom zoom percent"
                title="Custom zoom percent"
              />
              <span>%</span>
            </label>
          ) : null}
        </div>
      </div>

      <div className="toolbar-separator" aria-hidden="true" />

      <div className="toolbar-group toolbar-actions">
        <button
          type="button"
          className={`toolbar-button toolbar-button-secondary toolbar-icon-button${isFullscreen ? ' toolbar-button-active' : ''}`}
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          title="Fullscreen (F)"
          aria-pressed={isFullscreen}
        >
          {isFullscreen ? (
            <Minimize2 size={16} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Maximize2 size={16} strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          className={`toolbar-button toolbar-button-secondary toolbar-icon-button${isPictureMode ? ' toolbar-button-active' : ''}`}
          onClick={onTogglePictureMode}
          disabled={!hasSelectedImage}
          aria-label={isPictureMode ? 'Exit Picture Mode' : 'Picture Mode'}
          title="Picture Mode (P)"
          aria-pressed={isPictureMode}
        >
          <Monitor size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
        {hasTagIndex ? (
          <button
            type="button"
            className={`toolbar-button toolbar-button-secondary toolbar-icon-button toolbar-tags-button${activeTagCount > 0 ? ' toolbar-button-active' : ''}`}
            onClick={onShowTagFilter}
            aria-label={activeTagCount > 0 ? `Filter by tags (${activeTagCount} active)` : 'Filter by tags'}
            title={activeTagCount > 0 ? `Filtering by ${activeTagCount} tag${activeTagCount === 1 ? '' : 's'}` : 'Filter by tags'}
          >
            <Tags size={16} strokeWidth={1.75} aria-hidden="true" />
            {activeTagCount > 0 ? <span className="toolbar-badge">{activeTagCount}</span> : null}
          </button>
        ) : null}
        {onToggleExif ? (
          <button
            type="button"
            className={`toolbar-button toolbar-button-secondary toolbar-icon-button${isExifOpen ? ' toolbar-button-active' : ''}`}
            onClick={onToggleExif}
            aria-label="Photo info"
            aria-pressed={!!isExifOpen}
            title="Photo info (I)"
          >
            <Info size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        ) : null}
        <button
          type="button"
          className="toolbar-button toolbar-button-secondary toolbar-icon-button"
          onClick={onShowSlideshowConfig}
          aria-label="Slideshow settings"
          title="Slideshow settings (Space to play/pause)"
        >
          <SlidersHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
        {onThemeChange ? (
          <button
            type="button"
            className="toolbar-button toolbar-button-secondary toolbar-icon-button"
            onClick={() => onThemeChange(nextTheme)}
            aria-label="Switch theme"
            title={`Theme: ${THEME_LABELS[theme]} — click for ${THEME_LABELS[nextTheme]}`}
          >
            <Palette size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        ) : null}
        <button
          type="button"
          className="toolbar-button toolbar-button-secondary toolbar-icon-button toolbar-help-button"
          onClick={onShowHelp}
          aria-label="Show help"
          title="Keyboard & mouse controls (F1 or ?)"
        >
          <HelpCircle size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </header>
  )
}

export default memo(Toolbar)
