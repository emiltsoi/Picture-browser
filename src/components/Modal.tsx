import { useId, type ReactNode } from 'react'
import { useFocusTrap } from '../hooks/useFocusTrap'

interface ModalProps {
  title: string
  onClose: () => void
  children: ReactNode
}

export default function Modal({ title, onClose, children }: ModalProps) {
  const dialogRef = useFocusTrap(true, onClose)
  const titleId = useId()

  return (
    <div className="help-overlay" onClick={onClose}>
      <div
        className="help-dialog"
        ref={dialogRef}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="help-dialog-header">
          <h2 id={titleId}>{title}</h2>
          <button className="toolbar-button toolbar-button-secondary" onClick={onClose}>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
