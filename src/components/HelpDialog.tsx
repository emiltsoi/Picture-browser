import { useEffect, useState, type ReactNode } from 'react'
import Modal from './Modal'

interface HelpDialogProps {
  isOpen: boolean
  onClose: () => void
}

interface ShortcutRow {
  label: string
  keys: ReactNode
}

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>
}

const keyboardShortcuts: ShortcutRow[] = [
  {
    label: 'Previous / Next picture',
    keys: (
      <>
        <Kbd>←</Kbd> <Kbd>→</Kbd> / <Kbd>PgUp</Kbd> <Kbd>PgDn</Kbd>
      </>
    ),
  },
  {
    label: 'First / Last picture',
    keys: (
      <>
        <Kbd>Home</Kbd> / <Kbd>End</Kbd>
      </>
    ),
  },
  {
    label: 'Toggle fullscreen',
    keys: <Kbd>F</Kbd>,
  },
  {
    label: 'Toggle picture mode',
    keys: <Kbd>P</Kbd>,
  },
  {
    label: 'Toggle photo info',
    keys: <Kbd>I</Kbd>,
  },
  {
    label: 'Filter by filename',
    keys: <Kbd>/</Kbd>,
  },
  {
    label: 'Copy image',
    keys: (
      <>
        <Kbd>Ctrl</Kbd> + <Kbd>C</Kbd>
      </>
    ),
  },
  {
    label: 'Rename image',
    keys: <Kbd>F2</Kbd>,
  },
  {
    label: 'Move to Trash',
    keys: <Kbd>Del</Kbd>,
  },
  {
    label: 'Start / Pause slideshow',
    keys: <Kbd>Space</Kbd>,
  },
  {
    label: 'Stop slideshow / exit fullscreen / exit picture mode',
    keys: <Kbd>Esc</Kbd>,
  },
  {
    label: 'Actual / Fit Width / Fit Height / Fit Screen',
    keys: (
      <>
        <Kbd>1</Kbd> <Kbd>2</Kbd> <Kbd>3</Kbd> <Kbd>4</Kbd>
      </>
    ),
  },
  {
    label: 'Show this help',
    keys: (
      <>
        <Kbd>F1</Kbd> or <Kbd>?</Kbd>
      </>
    ),
  },
]

const pointerShortcuts: ShortcutRow[] = [
  {
    label: 'Previous / Next picture',
    keys: <Kbd>Wheel</Kbd>,
  },
  {
    label: 'Zoom in / out',
    keys: (
      <>
        <Kbd>Ctrl</Kbd> + <Kbd>Scroll</Kbd>
      </>
    ),
  },
  {
    label: 'Toggle zoom at cursor',
    keys: <Kbd>Double-click</Kbd>,
  },
  {
    label: 'Pan while zoomed',
    keys: <Kbd>Wheel</Kbd>,
  },
  {
    label: 'Pan horizontally while zoomed',
    keys: (
      <>
        <Kbd>Shift</Kbd> + <Kbd>Wheel</Kbd>
      </>
    ),
  },
  {
    label: 'Pan oversized image',
    keys: <Kbd>Drag / 1-finger drag</Kbd>,
  },
  {
    label: 'Zoom',
    keys: <Kbd>Pinch</Kbd>,
  },
  {
    label: 'Select picture',
    keys: <Kbd>Click thumbnail</Kbd>,
  },
  {
    label: 'Image actions menu',
    keys: <Kbd>Right-click</Kbd>,
  },
]

const fileShortcuts: ShortcutRow[] = [
  {
    label: 'Drag & drop a folder or image anywhere to open it',
    keys: <Kbd>Drop</Kbd>,
  },
  {
    label: 'Type a path and press Enter, or use File → Open',
    keys: <Kbd>Enter</Kbd>,
  },
  {
    label: 'Show the menu bar',
    keys: <Kbd>Alt</Kbd>,
  },
]

function ShortcutSection({ title, rows }: { title: string; rows: ShortcutRow[] }) {
  return (
    <section className="help-section">
      <h3>{title}</h3>
      {rows.map((row) => (
        <div key={row.label} className="help-shortcut-row">
          <span className="help-shortcut-label">{row.label}</span>
          <span className="help-shortcut-keys">{row.keys}</span>
        </div>
      ))}
    </section>
  )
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
        <ShortcutSection title="Keyboard" rows={keyboardShortcuts} />
        <ShortcutSection title="Mouse & Touch" rows={pointerShortcuts} />
        <ShortcutSection title="Opening files" rows={fileShortcuts} />
      </div>
      {version && <p className="help-version">Picture Browser v{version}</p>}
    </Modal>
  )
}
