import { useState } from 'react'
import { Search, X } from 'lucide-react'

export type TagFilterMode = 'and' | 'or'

export interface TagFilterProps {
  curatedTags: string[]
  selectedTags: Set<string>
  mode: TagFilterMode
  onTagToggle: (tag: string) => void
  onModeChange: (mode: TagFilterMode) => void
  onClear: () => void
}

export function TagFilter({ curatedTags, selectedTags, mode, onTagToggle, onModeChange, onClear }: TagFilterProps) {
  const [searchQuery, setSearchQuery] = useState('')

  const normalizedQuery = searchQuery.trim().toLowerCase()
  const filteredTags = normalizedQuery
    ? curatedTags.filter((tag) => tag.toLowerCase().includes(normalizedQuery))
    : curatedTags

  const selectedCount = selectedTags.size

  return (
    <div className="tag-filter">
      <div className="tag-filter-header">
        <div className="segmented-control" role="radiogroup" aria-label="Tag match mode">
          <label className={`segmented-option${mode === 'and' ? ' segmented-option-active' : ''}`}>
            <input
              type="radio"
              className="segmented-radio"
              name="tag-mode"
              value="and"
              checked={mode === 'and'}
              onChange={() => onModeChange('and')}
            />
            <span>AND</span>
          </label>
          <label className={`segmented-option${mode === 'or' ? ' segmented-option-active' : ''}`}>
            <input
              type="radio"
              className="segmented-radio"
              name="tag-mode"
              value="or"
              checked={mode === 'or'}
              onChange={() => onModeChange('or')}
            />
            <span>OR</span>
          </label>
        </div>
        {selectedCount > 0 && (
          <button type="button" className="tag-filter-clear" onClick={onClear}>
            Clear ({selectedCount})
          </button>
        )}
      </div>

      <div className="tag-filter-search-wrap">
        <Search size={14} strokeWidth={1.75} className="tag-filter-search-icon" aria-hidden="true" />
        <input
          type="text"
          className="tag-filter-search"
          placeholder="Search tags..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          aria-label="Search tags"
        />
        {searchQuery ? (
          <button
            type="button"
            className="tag-filter-search-clear"
            onClick={() => setSearchQuery('')}
            aria-label="Clear tag search"
            title="Clear tag search"
          >
            <X size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="tag-filter-list">
        {filteredTags.length === 0 ? (
          <p className="tag-filter-empty">No tags found</p>
        ) : (
          filteredTags.map((tag) => {
            const isSelected = selectedTags.has(tag)
            return (
              <label
                key={tag}
                className={`tag-filter-item${isSelected ? ' tag-filter-item-selected' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => onTagToggle(tag)}
                />
                <span>{tag}</span>
              </label>
            )
          })
        )}
      </div>
    </div>
  )
}
