import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { useFocusTrap } from '../../src/hooks/useFocusTrap'

function Harness() {
  const [open, setOpen] = useState(false)
  const trapRef = useFocusTrap(open, () => setOpen(false))
  return (
    <div>
      <button type="button" data-testid="opener" onClick={() => setOpen(true)}>
        Open dialog
      </button>
      {open ? (
        <div ref={trapRef}>
          <button type="button" data-testid="inside-first">
            First inside
          </button>
          <button type="button" data-testid="inside-last" onClick={() => setOpen(false)}>
            Close via button
          </button>
        </div>
      ) : null}
    </div>
  )
}

describe('useFocusTrap', () => {
  it('moves focus into the dialog on open and restores it on close', () => {
    render(<Harness />)

    const opener = screen.getByTestId('opener')
    opener.focus()
    expect(document.activeElement).toBe(opener)

    fireEvent.click(opener)
    expect(document.activeElement).toBe(screen.getByTestId('inside-first'))

    fireEvent.click(screen.getByTestId('inside-last'))
    // Closing must hand focus back to whatever had it before — dropping to
    // <body> strands keyboard users at the top of the app.
    expect(document.activeElement).toBe(opener)
  })

  it('restores focus when closed with Escape', () => {
    render(<Harness />)

    const opener = screen.getByTestId('opener')
    opener.focus()
    fireEvent.click(opener)
    expect(document.activeElement).not.toBe(opener)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(document.activeElement).toBe(opener)
  })

  it('does not crash when the previously focused element is gone', () => {
    function VanishingOpener() {
      const [open, setOpen] = useState(false)
      const [openerGone, setOpenerGone] = useState(false)
      const trapRef = useFocusTrap(open, () => {
        setOpenerGone(true)
        setOpen(false)
      })
      return (
        <div>
          {!openerGone && (
            <button type="button" data-testid="vanishing-opener" onClick={() => setOpen(true)}>
              Open
            </button>
          )}
          {open ? (
            <div ref={trapRef}>
              <button type="button">Inside</button>
            </div>
          ) : null}
        </div>
      )
    }

    render(<VanishingOpener />)
    const opener = screen.getByTestId('vanishing-opener')
    opener.focus()
    fireEvent.click(opener)

    expect(() => {
      fireEvent.keyDown(document, { key: 'Escape' })
    }).not.toThrow()
  })

  it('calls onClose when Escape is pressed', () => {
    const onClose = vi.fn()
    function EscapeHarness() {
      const trapRef = useFocusTrap(true, onClose)
      return (
        <div ref={trapRef}>
          <button type="button">Inside</button>
        </div>
      )
    }

    render(<EscapeHarness />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
