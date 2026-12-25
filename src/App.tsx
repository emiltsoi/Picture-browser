import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ImageItem, SortDirection, SortField, SlideshowConfig } from './types'
import Toolbar from './components/Toolbar'
import Sidebar from './components/Sidebar'
import Viewer from './components/Viewer'
import HelpDialog from './components/HelpDialog'
import Modal from './components/Modal'
import SlideshowConfigDialog from './components/SlideshowConfig'
import { TagFilter, type TagFilterMode } from './components/TagFilter'
import { useDirectory } from './hooks/useDirectory'
import { usePersistedState } from './hooks/usePersistedState'
import { useImageLoader } from './hooks/useImageLoader'
import { useNeighborPrefetch } from './hooks/useNeighborPrefetch'
import { useImageNavigation } from './hooks/useImageNavigation'
import { usePreviewWarmer } from './hooks/usePreviewWarmer'
import { useSlideshow } from './hooks/useSlideshow'
import { useViewerTransform } from './hooks/useViewerTransform'
import { classifyDroppedPath } from './utils/drop'
import { getEscapeAction } from './utils/escape'
import { normalizeSlideshowConfig } from './utils/slideshow'
import { shouldIgnoreKeyEvent } from './utils/keyboard'
import { getDisplaySelectedIndex } from './utils/image'
import { sortImages } from './utils/sort'

const DEFAULT_SLIDESHOW_CONFIG: SlideshowConfig = {
  intervalMs: 4000,
  order: 'forward',
  loop: true,
  stopAtEnd: false,
  transition: 'crossfade',
  transitionMs: 400,
}

const EMPTY_TAGS: string[] = []

function normalizeSavedSlideshowConfig(raw: unknown): SlideshowConfig {
  // Persisted config can be hand-edited nonsense — validate ranges and
  // the interval/transition invariant rather than trusting it.
  return normalizeSlideshowConfig({
    ...DEFAULT_SLIDESHOW_CONFIG,
    ...(typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw : {}),
  })
}

function getTagSet(map: Map<string, Set<string>>, fileName: string): Set<string> | undefined {
  const exact = map.get(fileName)
  if (exact) {
    return exact
  }
  const dotIndex = fileName.lastIndexOf('.')
  if (dotIndex > 0) {
    return map.get(fileName.slice(0, dotIndex))
  }
  return undefined
}

export default function App() {
  const api = window.pictureBrowserAPI
  const viewerStageRef = useRef<HTMLDivElement | null>(null)
  const viewerImageRef = useRef<HTMLImageElement | null>(null)
  const renderedWidthRef = useRef<number>(0)
  const lastLoadedPathRef = useRef<string | null>(null)

  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isPictureMode, setIsPictureMode] = useState(false)
  const [isHelpOpen, setIsHelpOpen] = useState(false)
  const [sortField, setSortField] = usePersistedState<SortField>('pictureBrowser.sortField', 'name')
  const [sortDirection, setSortDirection] = usePersistedState<SortDirection>('pictureBrowser.sortDirection', 'asc')
  const [thumbnailSize, setThumbnailSize] = usePersistedState<{ width: number; height: number }>('pictureBrowser.thumbnailSize', { width: 96, height: 72 })
  const [isSlideshowPlaying, setIsSlideshowPlaying] = useState(false)
  const [isSlideshowConfigOpen, setIsSlideshowConfigOpen] = useState(false)
  const [selectedTags, setSelectedTags] = useState<Set<string>>(new Set())
  const [tagFilterMode, setTagFilterMode] = useState<TagFilterMode>('and')
  const [isTagFilterOpen, setIsTagFilterOpen] = useState(false)
  const [slideshowConfig, setSlideshowConfig] = usePersistedState<SlideshowConfig>(
    'slideshowConfig',
    DEFAULT_SLIDESHOW_CONFIG,
    normalizeSavedSlideshowConfig,
  )

  const {
    directoryPath,
    loadedDirectoryPath,
    setDirectoryPath,
    images,
    selectedIndex,
    setSelectedIndex,
    tagIndex,
    isLoading,
    contentStale,
    error,
    setError,
    loadDirectory,
    browseDirectory,
    openImageFile,
  } = useDirectory({
    api,
    // Tag filters are user intent: they survive refreshes of the same folder
    // (refreshing to pick up new files must not silently drop the filter)
    // but reset when a genuinely different folder opens.
    onLoaded: (loadedPath) => {
      if (loadedPath !== lastLoadedPathRef.current) {
        setSelectedTags(new Set())
      }
      lastLoadedPathRef.current = loadedPath
    },
  })

  useEffect(() => {
    void api?.isFullscreen().then(setIsFullscreen)
  }, [api])

  const selectedImage = images[selectedIndex] ?? null

  const sortedNameOrderRef = useRef<{ paths: string[]; direction: SortDirection } | null>(null)
  const sortedImages = useMemo(() => {
    if (sortField !== 'name') {
      sortedNameOrderRef.current = null
      return sortImages(images, sortField, sortDirection)
    }
    const cached = sortedNameOrderRef.current
    if (cached && cached.direction === sortDirection && cached.paths.length === images.length) {
      const byPath = new Map<string, ImageItem>()
      for (const image of images) {
        byPath.set(image.path, image)
      }
      if (byPath.size === images.length) {
        const reordered: ImageItem[] = new Array(cached.paths.length)
        let allMatched = true
        for (let i = 0; i < cached.paths.length; i++) {
          const item = byPath.get(cached.paths[i])
          if (!item) {
            allMatched = false
            break
          }
          reordered[i] = item
        }
        if (allMatched) {
          return reordered
        }
      }
    }
    const sorted = sortImages(images, sortField, sortDirection)
    sortedNameOrderRef.current = {
      paths: sorted.map((image) => image.path),
      direction: sortDirection,
    }
    return sorted
  }, [images, sortField, sortDirection])

  const tagSetByKey = useMemo(() => {
    if (!tagIndex) {
      return null
    }
    const map = new Map<string, Set<string>>()
    for (const [key, entry] of Object.entries(tagIndex.images)) {
      map.set(key, new Set(entry.tags))
    }
    return map
  }, [tagIndex])

  const filteredImages = useMemo(() => {
    if (!tagSetByKey || selectedTags.size === 0) {
      return sortedImages
    }

    const selectedTagsArray = Array.from(selectedTags)

    return sortedImages.filter((image) => {
      const tagSet = getTagSet(tagSetByKey, image.name)

      if (!tagSet) {
        return false
      }

      if (tagFilterMode === 'and') {
        return selectedTagsArray.every((tag) => tagSet.has(tag))
      }
      return selectedTagsArray.some((tag) => tagSet.has(tag))
    })
  }, [sortedImages, tagSetByKey, selectedTags, tagFilterMode])

  const displaySelectedIndex = useMemo(
    () => getDisplaySelectedIndex(filteredImages, selectedImage?.path),
    [filteredImages, selectedImage],
  )

  // When the tag filter excludes the current selection, fall back to the first
  // displayed image so the sidebar and viewer agree.
  useEffect(() => {
    if (!selectedImage) return
    if (filteredImages.some((img) => img.path === selectedImage.path)) return
    const firstDisplayed = filteredImages[0]
    setSelectedIndex(
      firstDisplayed
        ? images.findIndex((img) => img.path === firstDisplayed.path)
        : -1
    )
  }, [filteredImages, selectedImage, images, setSelectedIndex])

  const { selectFilteredIndex, goToPreviousImage, goToNextImage, directionRef: navigationDirectionRef } = useImageNavigation(
    images,
    filteredImages,
    setSelectedIndex,
  )

  const { naturalImageSize, isImageLoading, imageLoadError, onImageLoad, onImageError } = useImageLoader({
    selectedImage,
    renderedWidthRef,
  })

  const {
    fitMode,
    customZoomPercent,
    picturePan,
    changeFitMode,
    setCustomZoomPercent,
    onDoubleClick,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
  } = useViewerTransform({
    isPictureMode,
    naturalImageSize,
    selectedPath: selectedImage?.path ?? null,
    selectedIndex,
    viewerStageRef,
    viewerImageRef,
    renderedWidthRef,
    onNavigateNext: goToNextImage,
    onNavigatePrev: goToPreviousImage,
  })

  // Neighbor warming needs the fit/zoom state above — prefetching the wrong
  // URL variant (preview when the viewer will display the original) is a
  // guaranteed memory-cache miss.
  useNeighborPrefetch(
    filteredImages,
    displaySelectedIndex,
    fitMode,
    customZoomPercent,
    viewerStageRef,
    loadedDirectoryPath,
  )

  const statusText = useMemo(() => {
    if (filteredImages.length === 0) {
      // Distinguish the lies from the truth: filters excluding everything is
      // not "nothing loaded".
      if (images.length > 0) {
        return 'No images match the active filters'
      }
      return 'No images loaded'
    }

    return `${displaySelectedIndex + 1} / ${filteredImages.length}`
  }, [filteredImages.length, displaySelectedIndex, images.length])

  const emptyStateReason = useMemo(() => {
    if (images.length > 0 && filteredImages.length === 0) {
      return 'filtered-empty' as const
    }
    // Loading is its own state: showing the cold-start "open a folder" copy
    // for the duration of a load is a lie — the user just opened one.
    if (images.length === 0 && isLoading) {
      return 'loading' as const
    }
    if (images.length === 0 && loadedDirectoryPath) {
      return 'folder-empty' as const
    }
    return 'no-folder' as const
  }, [images.length, filteredImages.length, loadedDirectoryPath, isLoading])

  useSlideshow({
    isPlaying: isSlideshowPlaying,
    config: slideshowConfig,
    imageCount: filteredImages.length,
    currentIndex: displaySelectedIndex,
    onNavigate: selectFilteredIndex,
    onStop: () => setIsSlideshowPlaying(false),
  })

  usePreviewWarmer(filteredImages, displaySelectedIndex)

  const directoryPathRef = useRef(directoryPath)
  const selectedImagePathRef = useRef(selectedImage?.path)
  useEffect(() => {
    directoryPathRef.current = directoryPath
    selectedImagePathRef.current = selectedImage?.path
  })

  const handleOpen = useCallback(() => {
    void loadDirectory()
  }, [loadDirectory])

  const handleBrowse = useCallback(() => {
    void browseDirectory()
  }, [browseDirectory])

  const handleOpenPicture = useCallback(() => {
    void openImageFile()
  }, [openImageFile])

  const handleRefresh = useCallback(() => {
    void loadDirectory(directoryPathRef.current, selectedImagePathRef.current)
  }, [loadDirectory])

  const handleShowHelp = useCallback(() => setIsHelpOpen(true), [])
  const handleShowSlideshowConfig = useCallback(() => setIsSlideshowConfigOpen(true), [])
  const handleShowTagFilter = useCallback(() => setIsTagFilterOpen(true), [])

  const handleToggleFullscreen = useCallback(async () => {
    if (!api) {
      setError('Desktop bridge is unavailable.')
      return
    }

    const nextValue = await api.toggleFullscreen()
    setIsFullscreen(nextValue)
  }, [api, setError])

  const handleTogglePictureMode = useCallback(async () => {
    if (!api) {
      setError('Desktop bridge is unavailable.')
      return
    }

    const nextPictureMode = !isPictureMode

    if (nextPictureMode && !isFullscreen) {
      const nextValue = await api.toggleFullscreen()
      setIsFullscreen(nextValue)
    }

    setIsPictureMode(nextPictureMode)
  }, [api, isPictureMode, isFullscreen, setError])

  const keyHandlerRef = useRef<(event: KeyboardEvent) => void>(() => {})
  useEffect(() => {
    keyHandlerRef.current = (event: KeyboardEvent) => {
      // Text controls, selects, and modified combos own their keys —
      // bare-key bindings only.
      if (shouldIgnoreKeyEvent(event)) {
        return
      }

      // Modals own the keyboard while open — the focus trap handles their
      // Escape — so nothing here may fire behind a dialog. (Previously Space
      // toggled the slideshow and arrows flipped images invisibly behind
      // open modals, and Escape both closed the dialog AND exited picture
      // mode in one press.)
      const anyModalOpen = isHelpOpen || isSlideshowConfigOpen || isTagFilterOpen
      if (anyModalOpen) {
        return
      }

      switch (event.key) {
        case 'ArrowLeft':
        case 'PageUp':
          event.preventDefault()
          goToPreviousImage()
          return
        case 'ArrowRight':
        case 'PageDown':
          event.preventDefault()
          goToNextImage()
          return
        case 'Home':
          event.preventDefault()
          selectFilteredIndex(0)
          return
        case 'End':
          event.preventDefault()
          selectFilteredIndex(filteredImages.length - 1)
          return
        case 'F1':
          event.preventDefault()
          setIsHelpOpen(true)
          return
        case '?':
          event.preventDefault()
          setIsHelpOpen(true)
          return
        case 'Escape': {
          event.preventDefault()
          const action = getEscapeAction({ isSlideshowPlaying, isFullscreen, isPictureMode })
          if (action === 'stop-slideshow') {
            setIsSlideshowPlaying(false)
          } else if (action === 'exit-fullscreen') {
            void handleToggleFullscreen()
          } else if (action === 'exit-picture-mode') {
            setIsPictureMode(false)
          }
          return
        }
        case ' ': {
          const active = document.activeElement
          if (
            active !== document.body &&
            active instanceof HTMLElement &&
            (active.tagName === 'BUTTON' || active.tagName === 'SELECT')
          ) {
            return
          }
          event.preventDefault()
          setIsSlideshowPlaying((current) => !current)
          return
        }
        case '1':
          changeFitMode('actual')
          return
        case '2':
          changeFitMode('fit-width')
          return
        case '3':
          changeFitMode('fit-height')
          return
        case '4':
          changeFitMode('fit-screen')
          return
        default:
          break
      }

      const key = event.key.toLowerCase()
      if (key === 'f') {
        event.preventDefault()
        void handleToggleFullscreen()
      } else if (key === 'p') {
        event.preventDefault()
        void handleTogglePictureMode()
      }
    }
  })

  useEffect(() => {
    const listener = (event: KeyboardEvent) => keyHandlerRef.current(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  // Cursor auto-hide: in immersive modes (fullscreen, picture mode,
  // slideshow) the pointer is chrome. Hide after 2.5s of stillness,
  // restore on any movement.
  const [isCursorHidden, setIsCursorHidden] = useState(false)
  const isCursorHiddenRef = useRef(false)
  const isImmersive = isFullscreen || isPictureMode || isSlideshowPlaying
  useEffect(() => {
    if (!isImmersive) {
      isCursorHiddenRef.current = false
      setIsCursorHidden(false)
      return
    }
    let timer = 0
    let lastArmedAt = 0
    const scheduleHide = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        isCursorHiddenRef.current = true
        setIsCursorHidden(true)
      }, 2500)
    }
    const onMouseMove = () => {
      if (isCursorHiddenRef.current) {
        isCursorHiddenRef.current = false
        setIsCursorHidden(false)
      }
      const now = Date.now()
      if (now - lastArmedAt >= 250) {
        lastArmedAt = now
        scheduleHide()
      }
    }
    lastArmedAt = Date.now()
    scheduleHide()
    window.addEventListener('mousemove', onMouseMove)
    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.clearTimeout(timer)
    }
  }, [isImmersive])

  // Slideshow state feedback: a persistent quiet pill while playing, and a
  // brief "paused" flash when stopped — otherwise in fullscreen there is no
  // way to tell whether the show is running.
  const [showPausedFlash, setShowPausedFlash] = useState(false)
  const wasPlayingRef = useRef(isSlideshowPlaying)
  useEffect(() => {
    if (wasPlayingRef.current && !isSlideshowPlaying) {
      setShowPausedFlash(true)
      const timer = window.setTimeout(() => setShowPausedFlash(false), 1600)
      wasPlayingRef.current = isSlideshowPlaying
      return () => window.clearTimeout(timer)
    }
    wasPlayingRef.current = isSlideshowPlaying
  }, [isSlideshowPlaying])

  // Native menu actions mirror the in-app controls. Kept behind a ref for
  // the same reason as the key handler: the subscription binds once while
  // the dispatch must always see current state.
  const menuActionRef = useRef<(action: string) => void>(() => {})
  useEffect(() => {
    menuActionRef.current = (action: string) => {
      switch (action) {
        case 'open-folder':
          void browseDirectory()
          return
        case 'open-file':
          void openImageFile()
          return
        case 'refresh-folder':
          if (directoryPath) {
            void loadDirectory(directoryPath, selectedImage?.path)
          }
          return
        case 'toggle-fullscreen':
          void handleToggleFullscreen()
          return
        case 'toggle-picture-mode':
          void handleTogglePictureMode()
          return
        case 'toggle-slideshow':
          setIsSlideshowPlaying((current) => !current)
          return
        case 'show-help':
          setIsHelpOpen(true)
          return
        default:
          break
      }
    }
  })

  useEffect(() => {
    return api?.onMenuAction((action) => menuActionRef.current(action))
  }, [api])

  // The title bar should answer "what am I looking at": current file when
  // one is open, otherwise the folder, otherwise just the app name.
  useEffect(() => {
    const base = 'Picture Browser'
    if (selectedImage) {
      document.title = `${selectedImage.name} — ${base}`
    } else if (directoryPath) {
      const folderName = directoryPath.split(/[\\/]/).filter(Boolean).pop() ?? directoryPath
      document.title = `${folderName} — ${base}`
    } else {
      document.title = base
    }
  }, [selectedImage, directoryPath])

  const curatedTags = useMemo(() => {
    if (!tagIndex) {
      return EMPTY_TAGS
    }
    return (
      tagIndex.curatedTags ??
      [...new Set(Object.values(tagIndex.images).flatMap((entry) => entry.tags))]
    )
  }, [tagIndex])

  return (
    <div
      className={`app-shell${isPictureMode ? ' app-shell-picture-mode' : ''}${isCursorHidden && isImmersive ? ' app-shell-cursor-hidden' : ''}`}
      onDragOver={(event) => {
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
      }}
      onDrop={(event) => {
        event.preventDefault()
        const file = event.dataTransfer.files[0]
        if (!file || !api) {
          return
        }
        const droppedPath = api.getPathForFile(file)
        if (!droppedPath) {
          return
        }
        const target = classifyDroppedPath(droppedPath)
        void loadDirectory(target.directory, target.preferredFile)
      }}
    >
      <Toolbar
        directoryPath={directoryPath}
        onDirectoryPathChange={setDirectoryPath}
        onOpen={handleOpen}
        onBrowse={handleBrowse}
        onOpenPicture={handleOpenPicture}
        onRefresh={handleRefresh}
        sortField={sortField}
        onSortFieldChange={setSortField}
        sortDirection={sortDirection}
        onSortDirectionChange={setSortDirection}
        fitMode={fitMode}
        onFitModeChange={changeFitMode}
        thumbnailSize={thumbnailSize}
        onThumbnailSizeChange={setThumbnailSize}
        customZoomPercent={customZoomPercent}
        onCustomZoomPercentChange={setCustomZoomPercent}
        isFullscreen={isFullscreen}
        onToggleFullscreen={handleToggleFullscreen}
        isPictureMode={isPictureMode}
        onTogglePictureMode={handleTogglePictureMode}
        onShowHelp={handleShowHelp}
        onShowSlideshowConfig={handleShowSlideshowConfig}
        hasTagIndex={tagIndex !== null}
        activeTagCount={selectedTags.size}
        onShowTagFilter={handleShowTagFilter}
        isLoading={isLoading}
        hasSelectedImage={!!selectedImage}
        isHidden={isPictureMode}
      />

      <main className={`content-grid${isPictureMode ? ' content-grid-picture-mode' : ''}`}>
        <Sidebar
          images={filteredImages}
          selectedIndex={displaySelectedIndex}
          onImageSelect={selectFilteredIndex}
          thumbnailSize={thumbnailSize}
          statusText={statusText}
          isLoading={isLoading}
          contentStale={contentStale}
          isHidden={isPictureMode}
          tagIndex={tagIndex}
        />
        <section className="viewer-panel">
          <Viewer
            selectedImage={selectedImage}
            fitMode={fitMode}
            customZoomPercent={customZoomPercent}
            isPictureMode={isPictureMode}
            picturePan={picturePan}
            naturalImageSize={naturalImageSize}
            isImageLoading={isImageLoading}
            imageLoadError={imageLoadError}
            isSlideshowPlaying={isSlideshowPlaying}
            slideshowTransition={slideshowConfig.transition}
            slideshowTransitionMs={slideshowConfig.transitionMs}
            navigationDirection={navigationDirectionRef.current}
            onDoubleClick={onDoubleClick}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onImageLoad={onImageLoad}
            onImageError={onImageError}
            viewerStageRef={viewerStageRef}
            viewerImageRef={viewerImageRef}
            tagIndex={tagIndex}
            emptyState={emptyStateReason}
            onClearFilters={() => setSelectedTags(new Set())}
          />
        </section>
      </main>
      {error ? (
        <div className="error-banner" role="alert">
          <span className="error-banner-text">{error}</span>
          <button
            className="error-banner-dismiss"
            onClick={() => setError('')}
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      ) : null}
      {isSlideshowPlaying && (
        <div className="slideshow-indicator" role="status">
          Slideshow playing
        </div>
      )}
      {showPausedFlash && (
        <div className="slideshow-indicator slideshow-indicator-flash" role="status">
          Slideshow paused
        </div>
      )}

      <HelpDialog isOpen={isHelpOpen} onClose={() => setIsHelpOpen(false)} />
      {isTagFilterOpen && tagIndex && (
        <Modal title="Tag Filter" onClose={() => setIsTagFilterOpen(false)}>
          <TagFilter
            curatedTags={curatedTags}
            selectedTags={selectedTags}
            mode={tagFilterMode}
            onTagToggle={(tag) => {
              setSelectedTags((prev) => {
                const next = new Set(prev)
                if (next.has(tag)) {
                  next.delete(tag)
                } else {
                  next.add(tag)
                }
                return next
              })
            }}
            onModeChange={setTagFilterMode}
            onClear={() => setSelectedTags(new Set())}
          />
        </Modal>
      )}
      <SlideshowConfigDialog
        config={slideshowConfig}
        onConfigChange={setSlideshowConfig}
        isOpen={isSlideshowConfigOpen}
        onClose={() => setIsSlideshowConfigOpen(false)}
      />
    </div>
  )
}
