import { useEffect, useRef } from 'react'

interface HelpDialogProps {
  isOpen: boolean
  onClose: () => void
}

export default function HelpDialog({ isOpen, onClose }: HelpDialogProps) {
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

  return (
    <div className="help-overlay" onClick={onClose}>
      <div className="help-dialog" ref={dialogRef} onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="help-title">
        <div className="help-dialog-header">
          <h2 id="help-title">Controls</h2>
          <button className="toolbar-button toolbar-button-secondary" onClick={onClose}>
            Close
          </button>
        </div>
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
      </div>
    </div>
  )
}
