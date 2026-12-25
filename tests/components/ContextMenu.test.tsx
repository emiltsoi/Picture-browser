import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import ContextMenu, { type ContextMenuItem } from '../../src/components/ContextMenu'

describe('ContextMenu Component', () => {
  const createItems = (): ContextMenuItem[] => [
    { id: 'copy', label: 'Copy Image', shortcut: 'Ctrl+C', onSelect: vi.fn() },
    { id: 'disabled', label: 'Disabled Action', disabled: true, onSelect: vi.fn() },
    { type: 'separator' },
    { id: 'delete', label: 'Move to Trash', shortcut: 'Del', danger: true, onSelect: vi.fn() },
  ]

  it('returns null when closed', () => {
    const items = createItems()
    const { container } = render(
      <ContextMenu isOpen={false} x={100} y={100} items={items} onClose={vi.fn()} />,
    )
    expect(container.querySelector('[role="menu"]')).not.toBeInTheDocument()
  })

  it('renders menu items, shortcuts, danger class, and separators when open', () => {
    const items = createItems()
    render(<ContextMenu isOpen x={40} y={60} items={items} onClose={vi.fn()} />)

    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /Copy Image/ })).toBeInTheDocument()
    expect(screen.getByText('Ctrl+C')).toHaveClass('context-menu-shortcut')
    expect(screen.getByRole('separator')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /Move to Trash/ })).toHaveClass(
      'context-menu-item-danger',
    )
  })

  it('invokes onSelect and onClose when an enabled item is clicked', () => {
    const items = createItems()
    const onClose = vi.fn()
    render(<ContextMenu isOpen x={40} y={60} items={items} onClose={onClose} />)

    fireEvent.click(screen.getByRole('menuitem', { name: /Copy Image/ }))

    const copyItem = items[0]
    if (copyItem.type !== 'separator') {
      expect(copyItem.onSelect).toHaveBeenCalledTimes(1)
    }
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('respects disabled items and does not invoke onSelect or onClose', () => {
    const items = createItems()
    const onClose = vi.fn()
    render(<ContextMenu isOpen x={40} y={60} items={items} onClose={onClose} />)

    const disabledBtn = screen.getByRole('menuitem', { name: 'Disabled Action' })
    expect(disabledBtn).toBeDisabled()
    fireEvent.click(disabledBtn)

    const disabledItem = items[1]
    if (disabledItem.type !== 'separator') {
      expect(disabledItem.onSelect).not.toHaveBeenCalled()
    }
    expect(onClose).not.toHaveBeenCalled()
  })

  it('closes on Escape key and outside mousedown', () => {
    const items = createItems()
    const onClose = vi.fn()
    render(
      <div>
        <div data-testid="outside">Outside</div>
        <ContextMenu isOpen x={40} y={60} items={items} onClose={onClose} />
      </div>,
    )

    // Clicking inside menu does not trigger outside close
    fireEvent.mouseDown(screen.getByRole('menu'))
    expect(onClose).not.toHaveBeenCalled()

    // Outside mousedown closes
    fireEvent.mouseDown(screen.getByTestId('outside'))
    expect(onClose).toHaveBeenCalledTimes(1)

    // Escape closes
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)

    // Window blur and resize close
    fireEvent(window, new Event('blur'))
    fireEvent(window, new Event('resize'))
    expect(onClose).toHaveBeenCalledTimes(4)
  })

  it('clamps position within the viewport when opened near screen edges', () => {
    const originalWidth = window.innerWidth
    const originalHeight = window.innerHeight
    Object.defineProperty(window, 'innerWidth', { value: 500, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 400, configurable: true })

    try {
      const items = createItems()
      render(<ContextMenu isOpen x={490} y={390} items={items} onClose={vi.fn()} />)
      const menu = screen.getByRole('menu')
      const left = parseFloat(menu.style.left)
      const top = parseFloat(menu.style.top)
      // Fallback width=220, height=240, margin=8 => maxLeft=272, maxTop=152
      expect(left).toBeLessThanOrEqual(272)
      expect(top).toBeLessThanOrEqual(152)
    } finally {
      Object.defineProperty(window, 'innerWidth', { value: originalWidth, configurable: true })
      Object.defineProperty(window, 'innerHeight', { value: originalHeight, configurable: true })
    }
  })
})
