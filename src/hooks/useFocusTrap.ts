import { useEffect, useRef } from 'react'

export function useFocusTrap(isOpen: boolean, onClose: () => void) {
  const containerRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    if (!isOpen) return

    const container = containerRef.current
    if (!container) return

    // Remember what had focus: without restoration, closing the modal drops
    // focus to <body> and keyboard users lose their place in the app
    // entirely. Guarded with isConnected because the element may have been
    // unmounted while the modal was open.
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null

    // Queried fresh at every Tab press rather than snapshotted on open:
    // dialog content can change while open (validation errors, conditional
    // controls), and a stale snapshot wraps focus to detached or wrong
    // elements. The query is cheap at human keypress speed. Disabled
    // controls are excluded — they can't receive focus, so wrapping to one
    // would silently drop focus instead of cycling.
    const focusableSelector =
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    const focusableElements = () => Array.from(container.querySelectorAll<HTMLElement>(focusableSelector))

    focusableElements()[0]?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current()
        return
      }

      if (event.key !== 'Tab') return

      const elements = focusableElements()
      const firstElement = elements[0]
      const lastElement = elements[elements.length - 1]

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

    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      if (previouslyFocused?.isConnected) {
        previouslyFocused.focus()
      }
    }
  }, [isOpen])

  return containerRef
}
