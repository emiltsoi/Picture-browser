import { useEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, WheelEvent as ReactWheelEvent, PointerEvent as ReactPointerEvent } from 'react'
import type { FitMode, ImageItem, SortDirection, SortField, SlideshowConfig, TagIndex } from './types'
import Toolbar from './components/Toolbar'
import Sidebar from './components/Sidebar'
import Viewer from './components/Viewer'
import HelpDialog from './components/HelpDialog'
import SlideshowConfigDialog from './components/SlideshowConfig'
import { TagFilter, type TagFilterMode } from './components/TagFilter'
import { useSlideshow } from './hooks/useSlideshow'

const MIN_CUSTOM_ZOOM = 10
const MAX_CUSTOM_ZOOM = 800
const ZOOM_STEP = 10
const THUMBNAIL_CONCURRENCY = 6
const IMAGE_CACHE_MAX_SIZE = 20

class LRUCache<K, V> {
  private cache: Map<K, V>
  private maxSize: number

  constructor(maxSize: number) {
    this.cache = new Map()
    this.maxSize = maxSize
  }

  get(key: K): V | undefined {
    if (this.cache.has(key)) {
      const value = this.cache.get(key)
      this.cache.delete(key)
      this.cache.set(key, value!)
      return value
    }
    return undefined
  }

  set(key: K, value: V): void {
    if (this.cache.has(key)) {
      this.cache.delete(key)
    } else if (this.cache.size >= this.maxSize) {
      const firstKey = this.cache.keys().next().value
      if (firstKey !== undefined) {
        this.cache.delete(firstKey)
      }
    }
    this.cache.set(key, value)
  }

  has(key: K): boolean {
    return this.cache.has(key)
  }

  clear(): void {
    this.cache.clear()
  }
}

async function resolveImageUrl(api: NonNullable<typeof window.pictureBrowserAPI>, item: ImageItem, forThumbnail: boolean, thumbnailWidth?: number, thumbnailHeight?: number) {
  if (forThumbnail && thumbnailWidth !== undefined && thumbnailHeight !== undefined) {
    return api.toThumbnailDataUrl(item.path, thumbnailWidth, thumbnailHeight)
  }

  return api.toFileUrl(item.path)
}

function getParentDirectory(filePath: string) {
  const normalizedPath = filePath.replace(/\\/g, '/')
  const lastSlashIndex = normalizedPath.lastIndexOf('/')

  if (lastSlashIndex <= 0) {
    return filePath
  }

  const parent = normalizedPath.slice(0, lastSlashIndex)
  return filePath.includes('\\') ? parent.replace(/\//g, '\\') : parent
}

export default function App() {
  const api = window.pictureBrowserAPI
  const viewerStageRef = useRef<HTMLDivElement | null>(null)
  const viewerImageRef = useRef<HTMLImageElement | null>(null)
  const thumbnailListRef = useRef<HTMLDivElement | null>(null)
  const dragStateRef = useRef<{ isDragging: boolean; startX: number; startY: number; scrollLeft: number; scrollTop: number; panX: number; panY: number }>({
    isDragging: false,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
    panX: 0,
    panY: 0,
  })
  const pointerStateRef = useRef<{ activePointers: Map<number, { x: number; y: number }>; initialDistance: number; initialZoom: number }>({
    activePointers: new Map(),
    initialDistance: 0,
    initialZoom: 100,
  })
  const imageUrlCacheRef = useRef(new LRUCache<string, string>(IMAGE_CACHE_MAX_SIZE))
  const loadedThumbnailPathsRef = useRef<Set<string>>(new Set())
  const [directoryPath, setDirectoryPath] = useState('')
  const [images, setImages] = useState<ImageItem[]>([])
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [sortField, setSortField] = useState<SortField>('name')
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc')
  const [fitMode, setFitMode] = useState<FitMode>('fit-screen')
  const [customZoomPercent, setCustomZoomPercent] = useState(100)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isPictureMode, setIsPictureMode] = useState(false)
  const [isHelpOpen, setIsHelpOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isImageLoading, setIsImageLoading] = useState(false)
  const [error, setError] = useState('')
  const [selectedImageUrl, setSelectedImageUrl] = useState('')
  const [thumbnailUrls, setThumbnailUrls] = useState<Record<string, string>>({})
  const [naturalImageSize, setNaturalImageSize] = useState({ width: 0, height: 0 })
  const [picturePan, setPicturePan] = useState({ x: 0, y: 0 })
  const [thumbnailSize, setThumbnailSize] = useState<{ width: number; height: number }>({ width: 96, height: 72 })
  const [isSlideshowPlaying, setIsSlideshowPlaying] = useState(false)
  const [isSlideshowConfigOpen, setIsSlideshowConfigOpen] = useState(false)
  const [tagIndex, setTagIndex] = useState<TagIndex | null>(null)
  const [selectedTags, setSelectedTags] = useState<Set<string>>(new Set())
  const [tagFilterMode, setTagFilterMode] = useState<TagFilterMode>('and')
  const [isTagFilterOpen, setIsTagFilterOpen] = useState(false)
  const [slideshowConfig, setSlideshowConfig] = useState<SlideshowConfig>(() => {
    const saved = localStorage.getItem('slideshowConfig')
    if (saved) {
      try {
        return JSON.parse(saved)
      } catch {
        // Fall back to defaults
      }
    }
    return {
      intervalMs: 4000,
      order: 'forward',
      loop: true,
      stopAtEnd: false,
      transition: 'crossfade',
      transitionMs: 400,
    }
  })

  useEffect(() => {
    localStorage.setItem('slideshowConfig', JSON.stringify(slideshowConfig))
  }, [slideshowConfig])

  const selectedImage = images[selectedIndex] ?? null

  const filteredImages = useMemo(() => {
    if (!tagIndex || selectedTags.size === 0) {
      return images
    }

    const selectedTagsArray = Array.from(selectedTags)

    return images.filter((image) => {
      const imageName = image.name.replace(/\.[^/.]+$/, '')
      const tagEntry = tagIndex.images[imageName]

      if (!tagEntry) {
        return false
      }

      if (tagFilterMode === 'and') {
        return selectedTagsArray.every((tag) => tagEntry.tags.includes(tag))
      } else {
        return selectedTagsArray.some((tag) => tagEntry.tags.includes(tag))
      }
    })
  }, [images, tagIndex, selectedTags, tagFilterMode])

  const displayImages = filteredImages
  const displaySelectedIndex = filteredImages.findIndex((img) => img.path === selectedImage?.path) ?? 0

  function clampZoomPercent(value: number) {
    return Math.max(MIN_CUSTOM_ZOOM, Math.min(MAX_CUSTOM_ZOOM, Math.round(value)))
  }

  function getRenderedImageSize() {
    const natW = naturalImageSize.width
    const natH = naturalImageSize.height

    if (natW <= 0 || natH <= 0) {
      return { width: 0, height: 0 }
    }

    const vpW = window.innerWidth
    const vpH = window.innerHeight

    switch (fitMode) {
      case 'fit-screen': {
        const scale = Math.min(vpW / natW, vpH / natH)
        return { width: natW * scale, height: natH * scale }
      }
      case 'fit-width':
        return { width: vpW, height: natH * (vpW / natW) }
      case 'fit-height':
        return { width: natW * (vpH / natH), height: vpH }
      case 'actual':
        return { width: natW, height: natH }
      case 'custom': {
        const scale = customZoomPercent / 100
        return { width: natW * scale, height: natH * scale }
      }
      default:
        return { width: natW, height: natH }
    }
  }

  function getClampedPicturePan(nextPanX: number, nextPanY: number) {
    const rendered = getRenderedImageSize()
    const vpW = window.innerWidth
    const vpH = window.innerHeight

    const overflowX = Math.max(0, rendered.width - vpW)
    const overflowY = Math.max(0, rendered.height - vpH)
    const maxPanX = overflowX / 2
    const maxPanY = overflowY / 2

    return {
      x: Math.max(-maxPanX, Math.min(maxPanX, nextPanX)),
      y: Math.max(-maxPanY, Math.min(maxPanY, nextPanY)),
    }
  }

  function getCurrentDisplayZoomPercent() {
    const natW = naturalImageSize.width

    if (natW <= 0) {
      return customZoomPercent
    }

    if (isPictureMode) {
      const rendered = getRenderedImageSize()
      return rendered.width > 0 ? clampZoomPercent((rendered.width / natW) * 100) : customZoomPercent
    }

    const imageElement = viewerImageRef.current
    const baseWidth = imageElement?.naturalWidth ?? natW

    if (!imageElement || baseWidth <= 0) {
      return customZoomPercent
    }

    const renderedWidth = imageElement.getBoundingClientRect().width
    if (renderedWidth <= 0) {
      return customZoomPercent
    }

    return clampZoomPercent((renderedWidth / baseWidth) * 100)
  }

  function syncCustomZoomFromCurrentDisplay() {
    setCustomZoomPercent(getCurrentDisplayZoomPercent())
  }

  function changeFitMode(nextFitMode: FitMode) {
    if (nextFitMode !== fitMode && selectedImageUrl) {
      syncCustomZoomFromCurrentDisplay()
    }

    setFitMode(nextFitMode)
    setPicturePan({ x: 0, y: 0 })
  }

  function getSelectedImageIndex(items: ImageItem[], filePath: string) {
    const index = items.findIndex((item) => item.path === filePath)
    return index >= 0 ? index : 0
  }

  function goToPreviousImage() {
    setSelectedIndex((current: number) => {
      const idx = displayImages.findIndex((img) => img.path === images[current]?.path)
      const prevIdx = Math.max(idx - 1, 0)
      return images.findIndex((img) => img.path === displayImages[prevIdx]?.path)
    })
  }

  function goToNextImage() {
    setSelectedIndex((current: number) => {
      const idx = displayImages.findIndex((img) => img.path === images[current]?.path)
      const nextIdx = Math.min(idx + 1, displayImages.length - 1)
      return images.findIndex((img) => img.path === displayImages[nextIdx]?.path)
    })
  }

  const statusText = useMemo(() => {
    if (displayImages.length === 0) {
      return 'No images loaded'
    }

    return `${displaySelectedIndex + 1} / ${displayImages.length}`
  }, [displayImages.length, displaySelectedIndex])

  useSlideshow({
    isPlaying: isSlideshowPlaying,
    config: slideshowConfig,
    imageCount: displayImages.length,
    currentIndex: displaySelectedIndex,
    onNext: () => setSelectedIndex((current) => {
      const idx = displayImages.findIndex((img) => img.path === images[current]?.path)
      const nextIdx = Math.min(idx + 1, displayImages.length - 1)
      return images.findIndex((img) => img.path === displayImages[nextIdx]?.path)
    }),
    onPrevious: () => setSelectedIndex((current) => {
      const idx = displayImages.findIndex((img) => img.path === images[current]?.path)
      const prevIdx = Math.max(idx - 1, 0)
      return images.findIndex((img) => img.path === displayImages[prevIdx]?.path)
    }),
    onShuffleIndex: (index) => setSelectedIndex(images.findIndex((img) => img.path === displayImages[index]?.path)),
  })

  useEffect(() => {
    if (!api) {
      setError('Desktop bridge failed to load. Restart the app after the preload fix is applied.')
      return
    }

    void api.isFullscreen().then(setIsFullscreen)

    void api.getInitialFilePath().then((initialPath) => {
      if (initialPath) {
        const parentDirectory = getParentDirectory(initialPath)
        void loadDirectory(parentDirectory, initialPath)
      }
    })

    const cleanupFileAssoc = api.onFileOpenedFromAssociation((filePath) => {
      const parentDirectory = getParentDirectory(filePath)
      void loadDirectory(parentDirectory, filePath)
    })

    return cleanupFileAssoc
  }, [])

  useEffect(() => {
    if (!api) {
      return
    }

    const cleanup = api.onMenuAction((action) => {
      switch (action) {
        case 'open-folder':
          void handleBrowse()
          break
        case 'open-picture':
          void handleOpenPicture()
          break
        case 'toggle-fullscreen':
          void handleToggleFullscreen()
          break
        case 'toggle-picture-mode':
          void handleTogglePictureMode()
          break
        case 'show-help':
          setIsHelpOpen(true)
          break
      }
    })

    return cleanup
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const tagName = target?.tagName ?? ''
      const isTyping = tagName === 'INPUT' || tagName === 'TEXTAREA' || target?.isContentEditable

      if (isTyping) {
        return
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        goToPreviousImage()
        return
      }

      if (event.key === 'ArrowRight') {
        event.preventDefault()
        goToNextImage()
        return
      }

      if (event.key === 'Home') {
        event.preventDefault()
        setSelectedIndex(images.findIndex((img) => img.path === displayImages[0]?.path))
        return
      }

      if (event.key === 'End') {
        event.preventDefault()
        setSelectedIndex(images.findIndex((img) => img.path === displayImages[displayImages.length - 1]?.path))
        return
      }

      if (event.key === 'Escape' && isPictureMode) {
        event.preventDefault()
        setIsPictureMode(false)
        return
      }

      if (event.key === 'Escape' && isHelpOpen) {
        event.preventDefault()
        setIsHelpOpen(false)
        return
      }

      if (event.key === 'Escape' && isSlideshowPlaying) {
        event.preventDefault()
        setIsSlideshowPlaying(false)
        return
      }

      if (event.key === ' ') {
        event.preventDefault()
        setIsSlideshowPlaying((current) => !current)
        return
      }

      if (event.key.toLowerCase() === 'f') {
        event.preventDefault()
        void handleToggleFullscreen()
        return
      }

      if (event.key.toLowerCase() === 'p') {
        event.preventDefault()
        void handleTogglePictureMode()
        return
      }

      if (event.key === '1') {
        changeFitMode('actual')
        return
      }

      if (event.key === '2') {
        changeFitMode('fit-width')
        return
      }

      if (event.key === '3') {
        changeFitMode('fit-height')
        return
      }

      if (event.key === '4') {
        changeFitMode('fit-screen')
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [images.length, isHelpOpen, isPictureMode])

  useEffect(() => {
    const onMouseMove = (event: MouseEvent) => {
      const stage = viewerStageRef.current
      const dragState = dragStateRef.current

      if (!stage || !dragState.isDragging) {
        return
      }

      const deltaX = event.clientX - dragState.startX
      const deltaY = event.clientY - dragState.startY

      if (isPictureMode) {
        setPicturePan(getClampedPicturePan(dragState.panX + deltaX, dragState.panY + deltaY))
        return
      }

      stage.scrollLeft = dragState.scrollLeft - deltaX
      stage.scrollTop = dragState.scrollTop - deltaY
    }

    const onMouseUp = () => {
      const stage = viewerStageRef.current
      dragStateRef.current.isDragging = false
      stage?.classList.remove('viewer-stage-dragging')
    }

    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)

    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [isPictureMode, fitMode, customZoomPercent, naturalImageSize])

  // Reload directory when sort field or direction changes
  useEffect(() => {
    if (directoryPath) {
      loadDirectory(directoryPath, images[selectedIndex]?.path)
    }
  }, [sortField, sortDirection])

  async function loadDirectory(nextPath?: string, preferredFilePath?: string) {
    if (!api) {
      setError('Desktop bridge is unavailable.')
      return
    }

    const pathToLoad = (nextPath ?? directoryPath).trim()

    if (!pathToLoad) {
      setError('Enter or choose a folder path.')
      return
    }

    setIsLoading(true)
    setError('')

    try {
      const exists = await api.directoryExists(pathToLoad)
      if (!exists) {
        setError('Directory not found or inaccessible.')
        setImages([])
        setSelectedIndex(0)
        setTagIndex(null)
        setSelectedTags(new Set())
        return
      }

      const loadedImages = await api.loadDirectory(pathToLoad, sortField, sortDirection)
      const tagData = await api.readTagIndex(pathToLoad)

      setDirectoryPath(pathToLoad)
      setImages(loadedImages)
      setTagIndex(tagData)
      setSelectedTags(new Set())
      setThumbnailUrls({})
      loadedThumbnailPathsRef.current.clear()
      imageUrlCacheRef.current.clear()
      setSelectedImageUrl('')
      setPicturePan({ x: 0, y: 0 })
      setSelectedIndex(preferredFilePath ? getSelectedImageIndex(loadedImages, preferredFilePath) : 0)

      if (loadedImages.length === 0) {
        setError('No supported images found in this folder.')
      }
    } catch (loadError) {
      setImages([])
      setSelectedIndex(0)
      setError(loadError instanceof Error ? loadError.message : 'Failed to load the directory.')
    } finally {
      setIsLoading(false)
    }
  }

  async function handleBrowse() {
    if (!api) {
      setError('Desktop bridge is unavailable.')
      return
    }

    const pickedPath = await api.pickDirectory()
    if (pickedPath) {
      setDirectoryPath(pickedPath)
      await loadDirectory(pickedPath)
    }
  }

  async function handleOpenPicture() {
    if (!api) {
      setError('Desktop bridge is unavailable.')
      return
    }

    const pickedFile = await api.pickImageFile()
    if (!pickedFile) {
      return
    }

    const parentDirectory = getParentDirectory(pickedFile)
    setDirectoryPath(parentDirectory)
    await loadDirectory(parentDirectory, pickedFile)
  }

  async function handleToggleFullscreen() {
    if (!api) {
      setError('Desktop bridge is unavailable.')
      return
    }

    const nextValue = await api.toggleFullscreen()
    setIsFullscreen(nextValue)
  }

  async function handleTogglePictureMode() {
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
  }

  useEffect(() => {
    if (!api || !selectedImage) {
      setSelectedImageUrl('')
      setNaturalImageSize({ width: 0, height: 0 })
      setIsImageLoading(false)
      return
    }

    setNaturalImageSize({ width: 0, height: 0 })
    setIsImageLoading(true)
    let isCancelled = false

    const cachedUrl = imageUrlCacheRef.current.get(selectedImage.path)
    if (cachedUrl) {
      setSelectedImageUrl(cachedUrl)
      return
    }

    void resolveImageUrl(api, selectedImage, false).then((url) => {
      if (!isCancelled) {
        imageUrlCacheRef.current.set(selectedImage.path, url)
        setSelectedImageUrl(url)
      }
    }).catch(() => {
      if (!isCancelled) {
        setSelectedImageUrl('')
      }
    })

    return () => {
      isCancelled = true
    }
  }, [api, selectedImage])

  useEffect(() => {
    if (!api || displayImages.length === 0) {
      return
    }

    // Preload neighbors within the FILTERED list so navigation after tag
    // filtering hits the cache instead of loading from disk each time.
    const preloadRange = 2
    const indicesToPreload: number[] = []

    for (let i = 1; i <= preloadRange; i++) {
      const nextIndex = displaySelectedIndex + i
      const prevIndex = displaySelectedIndex - i

      if (nextIndex < displayImages.length) {
        indicesToPreload.push(nextIndex)
      }
      if (prevIndex >= 0) {
        indicesToPreload.push(prevIndex)
      }
    }

    let isCancelled = false

    void Promise.all(
      indicesToPreload.map(async (index) => {
        const image = displayImages[index]
        if (!image || imageUrlCacheRef.current.has(image.path)) {
          return null
        }

        try {
          const url = await resolveImageUrl(api, image, false)
          if (!isCancelled) {
            imageUrlCacheRef.current.set(image.path, url)
            const img = new Image()
            img.src = url
            void img.decode()
          }
        } catch {
          // Ignore preload errors
        }
        return null
      })
    )

    return () => {
      isCancelled = true
    }
  }, [api, displayImages, displaySelectedIndex])

  useEffect(() => {
    setPicturePan({ x: 0, y: 0 })
  }, [selectedIndex, isPictureMode, fitMode, customZoomPercent])

  useEffect(() => {
    if (!isPictureMode) {
      return
    }

    const stage = viewerStageRef.current
    if (stage) {
      stage.scrollLeft = 0
      stage.scrollTop = 0
    }

    setPicturePan((current) => getClampedPicturePan(current.x, current.y))
  }, [isPictureMode, selectedImageUrl, fitMode, customZoomPercent, naturalImageSize.width, naturalImageSize.height])

  useEffect(() => {
    const list = thumbnailListRef.current
    const selectedThumbnail = list?.querySelector<HTMLButtonElement>('.thumbnail-card-selected')

    selectedThumbnail?.scrollIntoView({
      block: 'center',
      inline: 'nearest',
    })
  }, [selectedIndex, images])

  useEffect(() => {
    setThumbnailUrls({})
  }, [thumbnailSize])

  useEffect(() => {
    if (!api || displayImages.length === 0) {
      setThumbnailUrls({})
      loadedThumbnailPathsRef.current.clear()
      return
    }

    // Load thumbnails for the FILTERED list near the current selection so the
    // visible (filtered) thumbnails are prioritized instead of full-album ones.
    const priorityImages = displayImages.slice(Math.max(0, displaySelectedIndex - 30), Math.min(displayImages.length, displaySelectedIndex + 31))
    const pendingImages = priorityImages.filter((item) => !loadedThumbnailPathsRef.current.has(item.path))

    if (pendingImages.length === 0) {
      return
    }

    let isCancelled = false
    let activeCount = 0
    let index = 0
    const results: Array<[string, string]> = []

    const processNext = async () => {
      if (isCancelled || index >= pendingImages.length) {
        return
      }

      while (activeCount < THUMBNAIL_CONCURRENCY && index < pendingImages.length) {
        const currentIndex = index++
        const item = pendingImages[currentIndex]
        activeCount++

        resolveImageUrl(api, item, true, thumbnailSize.width, thumbnailSize.height)
          .then((url) => {
            if (!isCancelled) {
              results.push([item.path, url])
              loadedThumbnailPathsRef.current.add(item.path)
            }
          })
          .catch((err) => {
            console.error('Failed to load thumbnail:', err)
          })
          .finally(() => {
            activeCount--
            if (!isCancelled && index < pendingImages.length) {
              void processNext()
            } else if (activeCount === 0) {
              setThumbnailUrls((current) => {
                const next = { ...current }
                for (const [filePath, url] of results) {
                  next[filePath] = url
                }
                return next
              })
            }
          })
      }
    }

    void processNext()

    return () => {
      isCancelled = true
    }
  }, [api, displayImages, displaySelectedIndex, thumbnailSize])

  function handleViewerWheel(event: ReactWheelEvent<HTMLDivElement>) {
    if (event.ctrlKey) {
      event.preventDefault()
      const delta = event.deltaY > 0 ? -ZOOM_STEP : ZOOM_STEP
      const baseZoom = fitMode === 'custom' ? customZoomPercent : getCurrentDisplayZoomPercent()
      setCustomZoomPercent(clampZoomPercent(baseZoom + delta))
      setFitMode('custom')
      return
    }

    if (Math.abs(event.deltaY) < 8) {
      return
    }

    event.preventDefault()

    if (event.deltaY > 0) {
      goToNextImage()
      return
    }

    goToPreviousImage()
  }

  function handleViewerPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    const stage = event.currentTarget as HTMLDivElement
    pointerStateRef.current.activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY })

    if (pointerStateRef.current.activePointers.size === 2) {
      const pointers = Array.from(pointerStateRef.current.activePointers.values())
      const dx = pointers[1].x - pointers[0].x
      const dy = pointers[1].y - pointers[0].y
      pointerStateRef.current.initialDistance = Math.sqrt(dx * dx + dy * dy)
      pointerStateRef.current.initialZoom = getCurrentDisplayZoomPercent()
      stage.setPointerCapture(event.pointerId)
    }
  }

  function handleViewerPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const pointers = pointerStateRef.current.activePointers

    if (pointers.size === 2 && pointers.has(event.pointerId)) {
      const otherId = Array.from(pointers.keys()).find((id) => id !== event.pointerId)
      if (otherId === undefined) return

      const other = pointers.get(otherId)
      if (!other) return

      const dx = other.x - event.clientX
      const dy = other.y - event.clientY
      const distance = Math.sqrt(dx * dx + dy * dy)

      if (pointerStateRef.current.initialDistance > 0) {
        const scale = distance / pointerStateRef.current.initialDistance
        const newZoom = clampZoomPercent(pointerStateRef.current.initialZoom * scale)
        setCustomZoomPercent(newZoom)
        if (fitMode !== 'custom') {
          setFitMode('custom')
        }
      }

      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    }
  }

  function handleViewerPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    pointerStateRef.current.activePointers.delete(event.pointerId)
    if (pointerStateRef.current.activePointers.size < 2) {
      pointerStateRef.current.initialDistance = 0
    }
  }

  function handleViewerMouseDown(event: ReactMouseEvent<HTMLDivElement>) {
    const stage = event.currentTarget
    if (!stage) {
      return
    }

    if (event.button !== 0) {
      return
    }

    const canPanHorizontally = isPictureMode ? true : stage.scrollWidth > stage.clientWidth
    const canPanVertically = isPictureMode ? true : stage.scrollHeight > stage.clientHeight

    if (!canPanHorizontally && !canPanVertically) {
      return
    }

    dragStateRef.current = {
      isDragging: true,
      startX: event.clientX,
      startY: event.clientY,
      scrollLeft: stage.scrollLeft,
      scrollTop: stage.scrollTop,
      panX: picturePan.x,
      panY: picturePan.y,
    }

    event.preventDefault()
    event.stopPropagation()
    viewerStageRef.current = stage
    stage.classList.add('viewer-stage-dragging')
  }

  return (
    <div className={`app-shell${isPictureMode ? ' app-shell-picture-mode' : ''}`}>
      <Toolbar
        directoryPath={directoryPath}
        onDirectoryPathChange={setDirectoryPath}
        onOpen={() => void loadDirectory()}
        onBrowse={() => void handleBrowse()}
        onOpenPicture={() => void handleOpenPicture()}
        sortField={sortField}
        onSortFieldChange={setSortField}
        sortDirection={sortDirection}
        onSortDirectionChange={(dir) => setSortDirection(dir)}
        fitMode={fitMode}
        onFitModeChange={changeFitMode}
        thumbnailSize={thumbnailSize}
        onThumbnailSizeChange={setThumbnailSize}
        customZoomPercent={customZoomPercent}
        onCustomZoomPercentChange={setCustomZoomPercent}
        isFullscreen={isFullscreen}
        onToggleFullscreen={() => void handleToggleFullscreen()}
        isPictureMode={isPictureMode}
        onTogglePictureMode={() => void handleTogglePictureMode()}
        onShowHelp={() => setIsHelpOpen(true)}
        onShowSlideshowConfig={() => setIsSlideshowConfigOpen(true)}
        hasTagIndex={tagIndex !== null}
        onShowTagFilter={() => setIsTagFilterOpen(true)}
        isLoading={isLoading}
        hasSelectedImage={!!selectedImage}
        isHidden={isPictureMode}
      />

      <main className={`content-grid${isPictureMode ? ' content-grid-picture-mode' : ''}`}>
        <Sidebar
          images={displayImages}
          selectedIndex={displaySelectedIndex}
          onImageSelect={(index) => setSelectedIndex(images.findIndex((img) => img.path === displayImages[index]?.path))}
          thumbnailUrls={thumbnailUrls}
          thumbnailSize={thumbnailSize}
          statusText={statusText}
          isLoading={isLoading}
          isHidden={isPictureMode}
          tagIndex={tagIndex}
        />
        <section className="viewer-panel">
          <Viewer
            selectedImage={selectedImage}
            selectedImageUrl={selectedImageUrl}
            fitMode={fitMode}
            customZoomPercent={customZoomPercent}
            isPictureMode={isPictureMode}
            picturePan={picturePan}
            naturalImageSize={naturalImageSize}
            isImageLoading={isImageLoading}
            isSlideshowPlaying={isSlideshowPlaying}
            slideshowTransition={slideshowConfig.transition}
            slideshowTransitionMs={slideshowConfig.transitionMs}
            onWheel={handleViewerWheel}
            onMouseDown={handleViewerMouseDown}
            onPointerDown={handleViewerPointerDown}
            onPointerMove={handleViewerPointerMove}
            onPointerUp={handleViewerPointerUp}
            onPointerCancel={handleViewerPointerUp}
            onImageLoad={(event) => {
              setNaturalImageSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })
              setIsImageLoading(false)
            }}
            onImageError={() => setIsImageLoading(false)}
            viewerStageRef={viewerStageRef}
            viewerImageRef={viewerImageRef}
            tagIndex={tagIndex}
          />
        </section>
      </main>
      {error ? <div className="error-banner">{error}</div> : null}
      <HelpDialog isOpen={isHelpOpen} onClose={() => setIsHelpOpen(false)} />
      {isTagFilterOpen && tagIndex && (
        <div className="modal-overlay" onClick={() => setIsTagFilterOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Tag Filter</h2>
              <button className="modal-close" onClick={() => setIsTagFilterOpen(false)}>
                ×
              </button>
            </div>
            <TagFilter
              curatedTags={tagIndex.curatedTags || Object.values(tagIndex.images).flatMap(entry => entry.tags).filter((tag, index, self) => self.indexOf(tag) === index)}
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
          </div>
        </div>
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
