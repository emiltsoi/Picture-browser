import { useEffect, useRef, useState, type FormEvent } from 'react'
import Modal from './Modal'

interface RenameDialogProps {
  isOpen: boolean
  currentName: string
  onSubmit: (nextName: string) => Promise<string | null> | string | null
  onClose: () => void
}

function RenameDialogContent({ currentName, onSubmit, onClose }: Omit<RenameDialogProps, 'isOpen'>) {
  const [value, setValue] = useState(currentName)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // Runs after Modal's useFocusTrap effect (child effects flush before parent effects),
  // so focus lands on the filename input with only the basename selected.
  useEffect(() => {
    const input = inputRef.current
    if (!input) return
    input.focus()
    const dotIndex = currentName.lastIndexOf('.')
    const selectionEnd = dotIndex > 0 ? dotIndex : currentName.length
    input.setSelectionRange(0, selectionEnd)
  }, [currentName])

  const trimmed = value.trim()

  const applyResult = (result: string | null) => {
    if (result) {
      setError(result)
      setIsSubmitting(false)
    } else {
      setIsSubmitting(false)
      onClose()
    }
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSubmitting || !trimmed) return
    setError(null)

    try {
      const outcome = onSubmit(trimmed)
      if (outcome && typeof (outcome as Promise<string | null>).then === 'function') {
        setIsSubmitting(true)
        void (outcome as Promise<string | null>)
          .then(applyResult)
          .catch((err: unknown) => {
            setError(err instanceof Error ? err.message : 'Failed to rename image.')
            setIsSubmitting(false)
          })
      } else {
        applyResult(outcome as string | null)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename image.')
      setIsSubmitting(false)
    }
  }

  return (
    <Modal title="Rename Image" onClose={onClose}>
      <form className="rename-form" onSubmit={handleSubmit}>
        <input
          ref={inputRef}
          type="text"
          className="rename-input"
          value={value}
          onChange={(event) => {
            setValue(event.target.value)
            if (error) setError(null)
          }}
          aria-label="New file name"
          aria-invalid={Boolean(error)}
          spellCheck={false}
          autoComplete="off"
          disabled={isSubmitting}
        />
        {error ? (
          <p className="rename-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="rename-actions">
          <button
            type="button"
            className="toolbar-button toolbar-button-secondary"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="toolbar-button toolbar-button-primary"
            disabled={isSubmitting || !trimmed}
          >
            Rename
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default function RenameDialog({ isOpen, currentName, onSubmit, onClose }: RenameDialogProps) {
  if (!isOpen) {
    return null
  }

  return (
    <RenameDialogContent
      key={currentName}
      currentName={currentName}
      onSubmit={onSubmit}
      onClose={onClose}
    />
  )
}
