import { useState, useEffect, useCallback } from 'react'
import type { ImageItem, SortField, SortDirection } from '../types'

interface UseImageLibraryOptions {
  api: NonNullable<typeof window.pictureBrowserAPI>
}

export function useImageLibrary({ api }: UseImageLibraryOptions) {
  const [directoryPath, setDirectoryPath] = useState('')
  const [images, setImages] = useState<ImageItem[]>([])
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [sortField, setSortField] = useState<SortField>('name')
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')

  const loadDirectory = useCallback(async (path: string, preferredFilePath?: string) => {
    if (!path) {
      return
    }

    setIsLoading(true)
    setError('')

    try {
      const exists = await api.directoryExists(path)
      if (!exists) {
        setError('The specified directory does not exist.')
        setIsLoading(false)
        return
      }

      const loadedImages = await api.loadDirectory(path, sortField, sortDirection)

      setDirectoryPath(path)
      setImages(loadedImages)
      setSelectedIndex(preferredFilePath ? getSelectedImageIndex(loadedImages, preferredFilePath) : 0)

      if (loadedImages.length === 0) {
        setError('No supported images found in this folder.')
      }
    } catch (loadError) {
      setImages([])
      setSelectedIndex(0)
      setError(`Failed to load directory: ${loadError instanceof Error ? loadError.message : 'Unknown error'}`)
    } finally {
      setIsLoading(false)
    }
  }, [api, sortField, sortDirection])

  // Reload directory when sort field or direction changes
  useEffect(() => {
    if (directoryPath) {
      loadDirectory(directoryPath, images[selectedIndex]?.path)
    }
  }, [sortField, sortDirection, loadDirectory])

  const getSelectedImageIndex = (items: ImageItem[], filePath: string) => {
    const index = items.findIndex((item) => item.path === filePath)
    return index >= 0 ? index : 0
  }

  return {
    directoryPath,
    setDirectoryPath,
    images,
    setImages,
    selectedIndex,
    setSelectedIndex,
    sortField,
    setSortField,
    sortDirection,
    setSortDirection,
    isLoading,
    error,
    loadDirectory,
  }
}
