import type { SlideshowConfig, SlideshowOrder, SlideshowTransition } from '../types'
import { normalizeSlideshowConfig } from '../utils/slideshow'
import Modal from './Modal'

interface SlideshowConfigProps {
  config: SlideshowConfig
  onConfigChange: (config: SlideshowConfig) => void
  isOpen: boolean
  onClose: () => void
}

const ORDER_OPTIONS: Array<{ value: SlideshowOrder; label: string }> = [
  { value: 'forward', label: 'Forward' },
  { value: 'reverse', label: 'Reverse' },
  { value: 'shuffle', label: 'Shuffle' },
]

const TRANSITION_OPTIONS: Array<{ value: SlideshowTransition; label: string }> = [
  { value: 'none', label: 'None' },
  { value: 'crossfade', label: 'Crossfade' },
  { value: 'slide', label: 'Slide' },
]

export default function SlideshowConfig({ config, onConfigChange, isOpen, onClose }: SlideshowConfigProps) {
  if (!isOpen) {
    return null
  }

  // normalizeSlideshowConfig enforces the cross-field invariant — the
  // transition can never outlast the interval, in whichever order the user
  // edits the two fields.
  const handleIntervalChange = (value: number) => {
    onConfigChange(normalizeSlideshowConfig({ ...config, intervalMs: value }))
  }

  const handleOrderChange = (order: SlideshowOrder) => {
    onConfigChange({ ...config, order })
  }

  const handleTransitionChange = (transition: SlideshowTransition) => {
    onConfigChange({ ...config, transition })
  }

  const handleTransitionMsChange = (value: number) => {
    onConfigChange(normalizeSlideshowConfig({ ...config, transitionMs: value }))
  }

  const handleLoopToggle = () => {
    onConfigChange({ ...config, loop: !config.loop })
  }

  const handleStopAtEndToggle = () => {
    onConfigChange({ ...config, stopAtEnd: !config.stopAtEnd })
  }

  return (
    <Modal title="Slideshow Settings" onClose={onClose}>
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

        <div className="control-group">
          <span>Order</span>
          <div className="segmented-control" role="group" aria-label="Order">
            {ORDER_OPTIONS.map((option) => {
              const isActive = config.order === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  className={`segmented-option${isActive ? ' segmented-option-active' : ''}`}
                  aria-pressed={isActive}
                  onClick={() => handleOrderChange(option.value)}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="control-group">
          <span>Transition</span>
          <div className="segmented-control" role="group" aria-label="Transition">
            {TRANSITION_OPTIONS.map((option) => {
              const isActive = config.transition === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  className={`segmented-option${isActive ? ' segmented-option-active' : ''}`}
                  aria-pressed={isActive}
                  onClick={() => handleTransitionChange(option.value)}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
        </div>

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

        <label className="toggle-row">
          <span>Loop</span>
          <span className="toggle-switch">
            <input
              type="checkbox"
              className="toggle-input"
              checked={config.loop}
              onChange={handleLoopToggle}
            />
            <span className="toggle-track" aria-hidden="true">
              <span className="toggle-thumb" />
            </span>
          </span>
        </label>

        <label className="toggle-row">
          <span>Stop at End</span>
          <span className="toggle-switch">
            <input
              type="checkbox"
              className="toggle-input"
              checked={config.stopAtEnd}
              onChange={handleStopAtEndToggle}
            />
            <span className="toggle-track" aria-hidden="true">
              <span className="toggle-thumb" />
            </span>
          </span>
        </label>
      </div>
    </Modal>
  )
}
