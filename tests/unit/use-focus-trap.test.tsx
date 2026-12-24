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

  it('wraps to dynamically added elements rather than the open-time snapshot', () => {
    // The dialog gains a button after opening. Tab-wrapping must use the
    // live element set — the snapshot taken at open time is stale.
    function DynamicHarness() {
      const [extra, setExtra] = useState(false)
      const trapRef = useFocusTrap(true, () => {})
      return (
        <div ref={trapRef}>
          <button type="button" data-testid="dyn-first">First</button>
          <button type="button" data-testid="dyn-add" onClick={() => setExtra(true)}>
            Add
          </button>
          {extra ? (
            <button type="button" data-testid="dyn-late">Late addition</button>
          ) : null}
        </div>
      )
    }

    render(<DynamicHarness />)
    fireEvent.click(screen.getByTestId('dyn-add'))

    const late = screen.getByTestId('dyn-late')
    late.focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(screen.getByTestId('dyn-first'))
  })

  it('excludes disabled controls from the wrap cycle', () => {
    function DisabledHarness() {
      const trapRef = useFocusTrap(true, () => {})
      return (
        <div ref={trapRef}>
          <button type="button" data-testid="dis-first">First</button>
          <button type="button" data-testid="dis-last" disabled>
            Disabled last
          </button>
        </div>
      )
    }

    render(<DisabledHarness />)
    // Only one enabled element exists, so it is both first and last:
    // Tab from it must wrap to itself, not attempt the disabled button.
    const first = screen.getByTestId('dis-first')
    first.focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(first)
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
