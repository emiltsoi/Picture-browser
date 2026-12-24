import { startTransition, useCallback, useEffect, useRef, useState } from 'react'
import type { ImageItem, TagIndex } from '../types'
import { getSelectedImageIndex } from '../utils/image'
import { getParentDirectory } from '../utils/path'

type Api = NonNullable<typeof window.pictureBrowserAPI>

type IsCurrent = { current: number }

function computeResolution(width: number | null, height: number | null): number | null {
  return width && height ? width * height : null
}

// Applies streamed-in per-file results to the image list, leaving files the
// batch didn't cover untouched. Shared by the metadata and dimension fills.
function mergeByPath<T>(
  current: ImageItem[],
  byPath: Map<string, T>,
  apply: (item: ImageItem, result: T) => ImageItem,
): ImageItem[] {
  return current.map((item) => {
    const result = byPath.get(item.path)
    return result ? apply(item, result) : item
  })
}

// Phase B: stat data plus cache-validated dimensions stream in after the fast
// skeleton scan. Chunk sizes are large because the main process already
// concurrency-limits internally; few IPC roundtrips is the point.
async function fillMetadata(
  api: Api,
  images: ImageItem[],
  requestId: number,
  loadRequestIdRef: IsCurrent,
  setImages: React.Dispatch<React.SetStateAction<ImageItem[]>>,
) {
  const paths = images.map((image) => image.path)
  const missingDims: string[] = []

  for (let i = 0; i < paths.length; i += METADATA_BATCH) {
    // A newer directory load superseded this fill — stop quietly.
    if (requestId !== loadRequestIdRef.current) {
      return
    }

    const chunk = paths.slice(i, i + METADATA_BATCH)
    let results
    try {
      results = await api.loadMetadata(chunk)
    } catch (error) {
      // A dropped batch means stale metadata for those files, not a broken
      // folder — keep streaming, but leave a trace for debugging.
      console.warn('Metadata batch failed; some file info may be incomplete:', error)
      continue
    }

    if (requestId !== loadRequestIdRef.current) {
      return
    }

    const metaByPath = new Map(results.map((m) => [m.path, m]))
    for (const meta of results) {
      if (meta.width === null) {
        missingDims.push(meta.path)
      }
    }
    // Metadata fills are non-urgent: marking them as transitions keeps
    // navigation and input rendering ahead of the re-sort/re-render churn
    // each streaming batch would otherwise cause.
    startTransition(() => {
      setImages((current) =>
        mergeByPath(current, metaByPath, (item, meta) => ({
          ...item,
          size: meta.size,
          modifiedTime: meta.modifiedTime,
          width: meta.width,
          height: meta.height,
          resolution: computeResolution(meta.width, meta.height),
          metadataPending: false,
        })),
      )
    })
  }

  // Phase C: header reads for the (few) files the persistent cache missed.
  // On repeat visits this set is empty and costs nothing.
  await fillDimensions(api, missingDims, requestId, loadRequestIdRef, setImages)
}

async function fillDimensions(
  api: Api,
  pending: string[],
  requestId: number,
  loadRequestIdRef: IsCurrent,
  setImages: React.Dispatch<React.SetStateAction<ImageItem[]>>,
) {
  for (let i = 0; i < pending.length; i += DIMENSIONS_BATCH) {
    // A newer directory load superseded this fill — stop quietly.
    if (requestId !== loadRequestIdRef.current) {
      return
    }

    const chunk = pending.slice(i, i + DIMENSIONS_BATCH)
    let results
    try {
      results = await api.loadDimensions(chunk)
    } catch (error) {
      console.warn('Dimension batch failed; some resolutions may be missing:', error)
      continue
    }

    if (requestId !== loadRequestIdRef.current) {
      return
    }

    const dimsByPath = new Map(results.map((d) => [d.path, d]))
    startTransition(() => {
      setImages((current) =>
        mergeByPath(current, dimsByPath, (item, dims) => ({
          ...item,
          width: dims.width,
          height: dims.height,
          resolution: computeResolution(dims.width, dims.height),
        })),
      )
    })
  }
}

interface UseDirectoryOptions {
  api: Api | undefined
  // Extra cleanup the caller wants when a directory (re)loads, e.g. clearing
  // tag selections.
  onLoaded?: (loadedPath: string) => void
}

// Metadata (stats + cached dims) streams in large chunks after the skeleton
// scan renders; header-read dimension fills stay smaller so individual slow
// files can't hold up a big batch.
const METADATA_BATCH = 500
const DIMENSIONS_BATCH = 200

export function useDirectory({ api, onLoaded }: UseDirectoryOptions) {
  const onLoadedRef = useRef(onLoaded)
  useEffect(() => {
    onLoadedRef.current = onLoaded
  })

  const [directoryPath, setDirectoryPath] = useState('')
  const [images, setImages] = useState<ImageItem[]>([])
  // The path of the folder actually loaded — distinct from directoryPath,
  // which is input-box state the user can edit without loading anything.
  const [loadedDirectoryPath, setLoadedDirectoryPath] = useState('')
  // True while a load of a DIFFERENT folder is in flight — the content on
  // screen belongs elsewhere. False during same-folder reloads so refreshes
  // (manual or file-watcher) don't flash skeletons or reset scroll.
  const [contentStale, setContentStale] = useState(false)
  const loadedDirectoryPathRef = useRef(loadedDirectoryPath)
  useEffect(() => {
    loadedDirectoryPathRef.current = loadedDirectoryPath
  })
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [tagIndex, setTagIndex] = useState<TagIndex | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const loadRequestIdRef = useRef(0)
  // Read the latest path inside loadDirectory without making it a dependency —
  // a changing dep would re-subscribe the mount effect below on every load.
  const directoryPathRef = useRef(directoryPath)
  useEffect(() => {
    directoryPathRef.current = directoryPath
  })

  const loadDirectory = useCallback(async (nextPath?: string, preferredFilePath?: string) => {
    if (!api) {
      setError('Desktop bridge is unavailable.')
      return
    }

    const pathToLoad = (nextPath ?? directoryPathRef.current).trim()

    if (!pathToLoad) {
      setError('Enter or choose a folder path.')
      return
    }

    const requestId = ++loadRequestIdRef.current
    setIsLoading(true)
    // Content is stale while a DIFFERENT folder is being loaded — the list
    // on screen belongs to somewhere else. Reloading the same folder (manual
    // refresh, file-watcher event) leaves content truthful, and the UI must
    // not flash skeletons or reset scroll over it.
    setContentStale(pathToLoad !== loadedDirectoryPathRef.current)
    setError('')

    try {
      // The tag index is auxiliary data: its failure must never take the
      // folder load down with it. Promise.all would reject the pair if the
      // index read throws, reporting "failed to load" for a folder that
      // loaded fine.
      const [imagesResult, tagsResult] = await Promise.allSettled([
        api.loadDirectory(pathToLoad),
        api.readTagIndex(pathToLoad),
      ])

      if (imagesResult.status === 'rejected') {
        throw imagesResult.reason
      }
      const loadedImages = imagesResult.value
      const tagData = tagsResult.status === 'fulfilled' ? tagsResult.value : null
      if (tagsResult.status === 'rejected') {
        console.warn('Tag index unreadable; continuing without tags:', tagsResult.reason)
      }

      // A newer load superseded this request — drop the stale result.
      if (requestId !== loadRequestIdRef.current) {
        return
      }

      if (loadedImages === null) {
        // The folder can't be read — but destroying the user's current
        // session over a typo or an unplugged network drive is worse than
        // useless. Keep what they have; the banner says what happened.
        setError('Directory not found or inaccessible.')
        return
      }

      setDirectoryPath(pathToLoad)
      setLoadedDirectoryPath(pathToLoad)
      setImages(loadedImages)
      setTagIndex(tagData)
      // Remember where the user was — the next launch restores it.
      try {
        localStorage.setItem('pictureBrowser.lastFolder', pathToLoad)
      } catch {
        // Best-effort preference.
      }
      onLoadedRef.current?.(pathToLoad)
      setSelectedIndex(preferredFilePath ? getSelectedImageIndex(loadedImages, preferredFilePath) : 0)

      if (loadedImages.length === 0) {
        setError('No supported images found in this folder.')
      }

      void fillMetadata(api, loadedImages, requestId, loadRequestIdRef, setImages)
    } catch (loadError) {
      if (requestId !== loadRequestIdRef.current) {
        return
      }
      // Same principle as the null-result path above: report, don't destroy.
      setError(loadError instanceof Error ? loadError.message : 'Failed to load the directory.')
    } finally {
      if (requestId === loadRequestIdRef.current) {
        setIsLoading(false)
        // Success or failure, the in-flight switch is over: what remains on
        // screen is the user's session, truthful for the folder it belongs to.
        setContentStale(false)
      }
    }
  }, [api])

  const browseDirectory = useCallback(async () => {
    if (!api) {
      setError('Desktop bridge is unavailable.')
      return
    }

    const pickedPath = await api.pickDirectory(directoryPathRef.current)
    if (pickedPath) {
      setDirectoryPath(pickedPath)
      await loadDirectory(pickedPath)
    }
  }, [api, loadDirectory])

  const openImageFile = useCallback(async () => {
    if (!api) {
      setError('Desktop bridge is unavailable.')
      return
    }

    const pickedFile = await api.pickImageFile(directoryPathRef.current)
    if (!pickedFile) {
      return
    }

    const parentDirectory = getParentDirectory(pickedFile)
    setDirectoryPath(parentDirectory)
    await loadDirectory(parentDirectory, pickedFile)
  }, [api, loadDirectory])

  // Initial file (launched via file association) + files opened while running.
  useEffect(() => {
    if (!api) {
      setError('The desktop bridge failed to initialize. Try restarting the app.')
      return
    }

    void api.getInitialFilePath().then((initialPath) => {
      if (initialPath) {
        const parentDirectory = getParentDirectory(initialPath)
        void loadDirectory(parentDirectory, initialPath)
        return
      }
      // No file opened via association: pick up where the user left off.
      try {
        const lastFolder = localStorage.getItem('pictureBrowser.lastFolder')
        if (lastFolder) {
          void loadDirectory(lastFolder)
        }
      } catch {
        // Best-effort preference.
      }
    })

    return api.onFileOpenedFromAssociation((filePath) => {
      const parentDirectory = getParentDirectory(filePath)
      void loadDirectory(parentDirectory, filePath)
    })
  }, [api, loadDirectory])

  return {
    directoryPath,
    loadedDirectoryPath,
    contentStale,
    setDirectoryPath,
    images,
    selectedIndex,
    setSelectedIndex,
    tagIndex,
    isLoading,
    error,
    setError,
    loadDirectory,
    browseDirectory,
    openImageFile,
  }
}
