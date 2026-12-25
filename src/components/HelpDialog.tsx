import { useEffect, useState } from 'react'
import Modal from './Modal'

interface HelpDialogProps {
  isOpen: boolean
  onClose: () => void
}

export default function HelpDialog({ isOpen, onClose }: HelpDialogProps) {
  const [version, setVersion] = useState('')

  useEffect(() => {
    if (isOpen && !version) {
      void window.pictureBrowserAPI?.getVersion().then(setVersion)
    }
  }, [isOpen, version])

  if (!isOpen) {
    return null
  }

  return (
    <Modal title="Controls" onClose={onClose}>
      <div className="help-grid">
        <div>
          <h3>Keyboard</h3>
          <p>Left / Right or PageUp / PageDown: Previous / Next picture</p>
          <p>Home / End: First / Last picture</p>
          <p>F: Toggle fullscreen</p>
          <p>P: Toggle picture mode</p>
          <p>Space: Start / Pause slideshow</p>
          <p>Esc: Stop slideshow, exit fullscreen, or exit picture mode</p>
          <p>1 / 2 / 3 / 4: Actual / Fit Width / Fit Height / Fit Screen</p>
          <p>F1 or ?: Show this help</p>
        </div>
        <div>
          <h3>Mouse &amp; Touch</h3>
          <p>Mouse wheel: Previous / Next picture</p>
          <p>Ctrl + Scroll: Zoom in / out</p>
          <p>Double-click: Toggle zoom at cursor</p>
          <p>While zoomed: Wheel pans, Shift + Wheel pans horizontally</p>
          <p>Left click + drag or one-finger drag: Pan oversized image</p>
          <p>Pinch: Zoom</p>
          <p>Click a thumbnail: Select picture</p>
        </div>
        <div>
          <h3>Opening files</h3>
          <p>Drag &amp; drop a folder or image anywhere to open it</p>
          <p>Type a path and press Enter, or use File → Open</p>
          <p>Press Alt for the menu bar</p>
        </div>
      </div>
      {version && <p className="help-version">Picture Browser v{version}</p>}
    </Modal>
  )
}
