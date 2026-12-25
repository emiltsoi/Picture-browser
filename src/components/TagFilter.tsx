import { useState } from 'react'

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
        <div className="tag-filter-mode">
          <label>
            <input
              type="radio"
              name="tag-mode"
              value="and"
              checked={mode === 'and'}
              onChange={() => onModeChange('and')}
            />
            AND
          </label>
          <label>
            <input
              type="radio"
              name="tag-mode"
              value="or"
              checked={mode === 'or'}
              onChange={() => onModeChange('or')}
            />
            OR
          </label>
        </div>
        {selectedCount > 0 && (
          <button className="tag-filter-clear" onClick={onClear}>
            Clear ({selectedCount})
          </button>
        )}
      </div>

      <input
        type="text"
        className="tag-filter-search"
        placeholder="Search tags..."
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
      />

      <div className="tag-filter-list">
        {filteredTags.length === 0 ? (
          <p className="tag-filter-empty">No tags found</p>
        ) : (
          filteredTags.map((tag) => (
            <label key={tag} className="tag-filter-item">
              <input
                type="checkbox"
                checked={selectedTags.has(tag)}
                onChange={() => onTagToggle(tag)}
              />
              <span>{tag}</span>
            </label>
          ))
        )}
      </div>
    </div>
  )
}
