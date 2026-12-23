import { useEffect, useState } from 'react'
import Modal from './Modal'

interface HelpDialogProps {
  isOpen: boolean
  onClose: () => void
}

export default function HelpDialog({ isOpen, onClose }: HelpDialogProps) {
  const [version, setVersion] = useState('')

  useEffect(() => {
    if (isOpen) {
      void window.pictureBrowserAPI?.getVersion().then(setVersion)
    }
  }, [isOpen])

  if (!isOpen) {
    return null
  }

  return (
    <Modal title="Controls" onClose={onClose}>
      <div className="help-grid">
        <div>
          <h3>Keyboard</h3>
          <p>Left / Right: Previous / Next picture</p>
          <p>Home / End: First / Last picture</p>
          <p>F: Toggle fullscreen</p>
          <p>P: Toggle picture mode</p>
          <p>Space: Start / Stop slideshow</p>
          <p>Esc: Exit picture mode or close help</p>
          <p>1 / 2 / 3 / 4: Actual / Fit Width / Fit Height / Fit Screen</p>
          <p>Ctrl + Scroll: Zoom in / out and switch to Custom Size</p>
        </div>
        <div>
          <h3>Mouse</h3>
          <p>Mouse wheel: Previous / Next picture</p>
          <p>Left click + drag: Pan oversized image</p>
          <p>Custom Size: Use zoom percentage or Ctrl + Scroll</p>
          <p>Click a thumbnail: Select picture</p>
        </div>
      </div>
      {version && <p className="help-version">Picture Browser v{version}</p>}
    </Modal>
  )
}
