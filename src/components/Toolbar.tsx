import { memo } from 'react'
import type { SortField, SortDirection, FitMode } from '../types'
import {
  MIN_CUSTOM_ZOOM,
  MAX_CUSTOM_ZOOM,
  ZOOM_STEP,
  clampZoomPercent,
} from '../utils/zoom'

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
}: ToolbarProps) {
  if (isHidden) {
    return null
  }

  return (
    <header className="toolbar">
      <div className="toolbar-path-group">
        <input
          className="path-input"
          value={directoryPath}
          onChange={(event) => onDirectoryPathChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              onOpen()
            }
          }}
          placeholder="Enter local path or network path, e.g. /home/user/Pictures, /Volumes/server/share, or C:\\Pictures"
        />
        <button className="toolbar-button" onClick={onOpen} disabled={isLoading}>
          Open
        </button>
        <button className="toolbar-button toolbar-button-secondary" onClick={onBrowse} disabled={isLoading}>
          Browse
        </button>
        <button className="toolbar-button toolbar-button-secondary" onClick={onOpenPicture} disabled={isLoading}>
          Open Picture
        </button>
        <button
          className="toolbar-button toolbar-button-secondary"
          onClick={onRefresh}
          disabled={isLoading || !directoryPath.trim()}
          title="Rescan the current folder"
        >
          Refresh
        </button>
      </div>
      <div className="toolbar-separator" />
      <div className="toolbar-controls">
        <div className="toolbar-group">
          <label className="control-group">
            <span>Sort</span>
            <select value={sortField} onChange={(event) => onSortFieldChange(event.target.value as SortField)}>
              {sortOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <button
            className="toolbar-button toolbar-button-secondary"
            onClick={() => onSortDirectionChange(sortDirection === 'asc' ? 'desc' : 'asc')}
            aria-label={`Sorted ${sortDirection === 'asc' ? 'ascending' : 'descending'} — click to reverse`}
            title={`Sorted ${sortDirection === 'asc' ? 'ascending' : 'descending'} — click to reverse`}
          >
            <span aria-hidden="true">{sortDirection === 'asc' ? '↑' : '↓'} </span>
            {sortDirection === 'asc' ? 'Ascending' : 'Descending'}
          </button>
        </div>
        <div className="toolbar-separator" />
        <div className="toolbar-group">
          <label className="control-group">
            <span>Fit</span>
            <select value={fitMode} onChange={(event) => onFitModeChange(event.target.value as FitMode)}>
              {fitOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="control-group">
            <span>Thumbnails</span>
            <select
              value={`${thumbnailSize.width}x${thumbnailSize.height}`}
              onChange={(event) => {
                const [w, h] = event.target.value.split('x').map(Number)
                onThumbnailSizeChange({ width: w, height: h })
              }}
            >
              <option value="64x48">Small</option>
              <option value="96x72">Medium</option>
              <option value="128x96">Large</option>
              <option value="192x144">Extra Large</option>
            </select>
          </label>
          {fitMode === 'custom' ? (
            <label className="control-group control-group-zoom">
              <span>Zoom</span>
              <input
                className="zoom-input"
                type="number"
                min={MIN_CUSTOM_ZOOM}
                max={MAX_CUSTOM_ZOOM}
                step={ZOOM_STEP}
                value={customZoomPercent}
                onChange={(event) => onCustomZoomPercentChange(clampZoomPercent(Number(event.target.value) || 100))}
              />
              <span>%</span>
            </label>
          ) : null}
        </div>
        <div className="toolbar-separator" />
        <div className="toolbar-group">
          <button className="toolbar-button" onClick={onToggleFullscreen}>
            {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          </button>
          <button className="toolbar-button toolbar-button-secondary" onClick={onTogglePictureMode} disabled={!hasSelectedImage}>
            {isPictureMode ? 'Exit Picture Mode' : 'Picture Mode'}
          </button>
        </div>
        <div className="toolbar-separator" />
        <div className="toolbar-group">
          {hasTagIndex && (
            <button
              className={`toolbar-button toolbar-button-secondary${activeTagCount > 0 ? ' toolbar-button-active' : ''}`}
              onClick={onShowTagFilter}
              title={activeTagCount > 0 ? `Filtering by ${activeTagCount} tag${activeTagCount === 1 ? '' : 's'}` : 'Filter by tags'}
            >
              {activeTagCount > 0 ? `Tags (${activeTagCount})` : 'Tags'}
            </button>
          )}
          <button className="toolbar-button toolbar-button-secondary" onClick={onShowSlideshowConfig}>
            Slideshow
          </button>
          <button className="toolbar-button toolbar-button-secondary toolbar-help-button" onClick={onShowHelp} aria-label="Show help">
            ?
          </button>
        </div>
      </div>
    </header>
  )
}

export default memo(Toolbar)
