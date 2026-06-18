import { useEffect, useRef } from 'react'
import type { SlideshowConfig, SlideshowOrder, SlideshowTransition } from '../types'

interface SlideshowConfigProps {
  config: SlideshowConfig
  onConfigChange: (config: SlideshowConfig) => void
  isOpen: boolean
  onClose: () => void
}

export default function SlideshowConfig({ config, onConfigChange, isOpen, onClose }: SlideshowConfigProps) {
  const dialogRef = useRef<HTMLDivElement>(null)

  // Focus trap for accessibility
  useEffect(() => {
    if (!isOpen || !dialogRef.current) return

    const focusableElements = dialogRef.current.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    )
    const firstElement = focusableElements[0] as HTMLElement
    const lastElement = focusableElements[focusableElements.length - 1] as HTMLElement

    firstElement?.focus()

    const handleTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return

      if (event.shiftKey) {
        if (document.activeElement === firstElement) {
          event.preventDefault()
          lastElement?.focus()
        }
      } else {
        if (document.activeElement === lastElement) {
          event.preventDefault()
          firstElement?.focus()
        }
      }
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    document.addEventListener('keydown', handleTab)
    document.addEventListener('keydown', handleEscape)

    return () => {
      document.removeEventListener('keydown', handleTab)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [isOpen, onClose])

  if (!isOpen) {
    return null
  }

  const handleIntervalChange = (value: number) => {
    onConfigChange({ ...config, intervalMs: Math.max(1000, Math.min(60000, value)) })
  }

  const handleOrderChange = (order: SlideshowOrder) => {
    onConfigChange({ ...config, order })
  }

  const handleTransitionChange = (transition: SlideshowTransition) => {
    onConfigChange({ ...config, transition })
  }

  const handleTransitionMsChange = (value: number) => {
    onConfigChange({ ...config, transitionMs: Math.max(200, Math.min(1000, value)) })
  }

  const handleLoopToggle = () => {
    onConfigChange({ ...config, loop: !config.loop })
  }

  const handleStopAtEndToggle = () => {
    onConfigChange({ ...config, stopAtEnd: !config.stopAtEnd })
  }

  return (
    <div className="help-overlay" onClick={onClose}>
      <div className="help-dialog" ref={dialogRef} onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="slideshow-title">
        <div className="help-dialog-header">
          <h2 id="slideshow-title">Slideshow Settings</h2>
          <button className="toolbar-button toolbar-button-secondary" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="slideshow-config">
          <label className="control-group">
            <span>Interval (seconds)</span>
            <input
              type="number"
              min="1"
              max="60"
              step="1"
              value={config.intervalMs / 1000}
              onChange={(event) => handleIntervalChange(Number(event.target.value) * 1000)}
            />
          </label>
          <label className="control-group">
            <span>Order</span>
            <select value={config.order} onChange={(event) => handleOrderChange(event.target.value as SlideshowOrder)}>
              <option value="forward">Forward</option>
              <option value="reverse">Reverse</option>
              <option value="shuffle">Shuffle</option>
            </select>
          </label>
          <label className="control-group">
            <span>Transition</span>
            <select value={config.transition} onChange={(event) => handleTransitionChange(event.target.value as SlideshowTransition)}>
              <option value="none">None</option>
              <option value="crossfade">Crossfade</option>
              <option value="slide">Slide</option>
            </select>
          </label>
          <label className="control-group">
            <span>Transition Duration (ms)</span>
            <input
              type="number"
              min="200"
              max="1000"
              step="50"
              value={config.transitionMs}
              onChange={(event) => handleTransitionMsChange(Number(event.target.value))}
            />
          </label>
          <label className="control-group checkbox-group">
            <input type="checkbox" checked={config.loop} onChange={handleLoopToggle} />
            <span>Loop</span>
          </label>
          <label className="control-group checkbox-group">
            <input type="checkbox" checked={config.stopAtEnd} onChange={handleStopAtEndToggle} />
            <span>Stop at End</span>
          </label>
        </div>
      </div>
    </div>
  )
}
