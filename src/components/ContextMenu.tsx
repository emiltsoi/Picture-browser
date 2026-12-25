import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

export type ContextMenuItem =
  | { type: 'separator' }
  | {
      type?: 'item'
      id: string
      label: string
      shortcut?: string
      icon?: ReactNode
      danger?: boolean
      disabled?: boolean
      onSelect: () => void
    }

interface ContextMenuProps {
  isOpen: boolean
  x: number
  y: number
  items: ContextMenuItem[]
  onClose: () => void
}

const FALLBACK_WIDTH = 220
const FALLBACK_HEIGHT = 240
const VIEWPORT_MARGIN = 8

function clampPosition(x: number, y: number, width: number, height: number) {
  const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN)
  const maxTop = Math.max(VIEWPORT_MARGIN, window.innerHeight - height - VIEWPORT_MARGIN)
  return {
    left: Math.min(Math.max(VIEWPORT_MARGIN, x), maxLeft),
    top: Math.min(Math.max(VIEWPORT_MARGIN, y), maxTop),
  }
}

export default function ContextMenu({ isOpen, x, y, items, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  const [position, setPosition] = useState(() => clampPosition(x, y, FALLBACK_WIDTH, FALLBACK_HEIGHT))

  useEffect(() => {
    onCloseRef.current = onClose
  })

  useLayoutEffect(() => {
    if (!isOpen) return
    const rect = menuRef.current?.getBoundingClientRect()
    const width = rect && rect.width > 0 ? rect.width : FALLBACK_WIDTH
    const height = rect && rect.height > 0 ? rect.height : FALLBACK_HEIGHT
    const next = clampPosition(x, y, width, height)
    setPosition((prev) => (prev.left === next.left && prev.top === next.top ? prev : next))
  }, [isOpen, x, y, items])

  useEffect(() => {
    if (!isOpen) return

    const handlePointerOutside = (event: MouseEvent | PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onCloseRef.current()
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onCloseRef.current()
      }
    }

    const handleWindowClose = () => {
      onCloseRef.current()
    }

    document.addEventListener('mousedown', handlePointerOutside)
    document.addEventListener('pointerdown', handlePointerOutside)
    document.addEventListener('keydown', handleKeyDown)
    window.addEventListener('blur', handleWindowClose)
    window.addEventListener('resize', handleWindowClose)

    return () => {
      document.removeEventListener('mousedown', handlePointerOutside)
      document.removeEventListener('pointerdown', handlePointerOutside)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('blur', handleWindowClose)
      window.removeEventListener('resize', handleWindowClose)
    }
  }, [isOpen])

  if (!isOpen) {
    return null
  }

  return (
    <div
      ref={menuRef}
      className="context-menu"
      role="menu"
      style={{ left: `${position.left}px`, top: `${position.top}px` }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {items.map((item, index) => {
        if (item.type === 'separator') {
          return <div key={`sep-${index}`} className="context-menu-separator" role="separator" />
        }

        return (
          <button
            key={item.id}
            type="button"
            className={`context-menu-item${item.danger ? ' context-menu-item-danger' : ''}`}
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              if (item.disabled) return
              item.onSelect()
              onClose()
            }}
          >
            {item.icon ? <span className="context-menu-icon" aria-hidden="true">{item.icon}</span> : null}
            <span className="context-menu-label">{item.label}</span>
            {item.shortcut ? <span className="context-menu-shortcut">{item.shortcut}</span> : null}
          </button>
        )
      })}
    </div>
  )
}
