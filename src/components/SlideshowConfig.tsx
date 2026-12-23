import type { SlideshowConfig, SlideshowOrder, SlideshowTransition } from '../types'
import { normalizeSlideshowConfig } from '../utils/slideshow'
import Modal from './Modal'

interface SlideshowConfigProps {
  config: SlideshowConfig
  onConfigChange: (config: SlideshowConfig) => void
  isOpen: boolean
  onClose: () => void
}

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
    </Modal>
  )
}
