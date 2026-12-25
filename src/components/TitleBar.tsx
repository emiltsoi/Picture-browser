import { memo } from 'react'
import { Image } from 'lucide-react'

interface TitleBarProps {
  title: string
  isHidden?: boolean
}

function TitleBar({ title, isHidden = false }: TitleBarProps) {
  if (isHidden) {
    return null
  }

  const trimmedTitle = title.trim()
  const showDetail = trimmedTitle.length > 0 && trimmedTitle !== 'Picture Browser'

  return (
    <div className="titlebar">
      <div className="titlebar-brand">
        <Image size={14} strokeWidth={1.75} aria-hidden="true" />
        <span className="titlebar-app-name">Picture Browser</span>
      </div>
      {showDetail && (
        <>
          <span className="titlebar-separator" aria-hidden="true">—</span>
          <span className="titlebar-title" title={trimmedTitle}>
            {trimmedTitle}
          </span>
        </>
      )}
    </div>
  )
}

export default memo(TitleBar)
