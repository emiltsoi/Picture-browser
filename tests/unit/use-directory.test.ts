import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useDirectory } from '../../src/hooks/useDirectory'
import type { ImageItem } from '../../src/types'

function makeImage(path: string, withDimensions = true): ImageItem {
  return {
    path,
    name: path.split(/[\\/]/).pop() ?? path,
    size: 1,
    modifiedTime: 0,
    width: withDimensions ? 1 : null,
    height: withDimensions ? 1 : null,
    resolution: withDimensions ? 1 : null,
    mimeType: 'image/jpeg',
    isAnimated: false,
  }
}

interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

function makeApi(overrides: Partial<NonNullable<typeof window.pictureBrowserAPI>> = {}) {
  return {
    pickDirectory: vi.fn(async () => null),
    pickImageFile: vi.fn(async () => null),
    loadDirectory: vi.fn(async () => [] as ImageItem[]),
    loadDimensions: vi.fn(async (paths: string[]) =>
      paths.map((path) => ({ path, width: 1920, height: 1080 }))
    ),
    toggleFullscreen: vi.fn(async () => false),
    isFullscreen: vi.fn(async () => false),
    getInitialFilePath: vi.fn(async () => null),
    readTagIndex: vi.fn(async () => null),
    onFileOpenedFromAssociation: vi.fn(() => () => {}),
    ...overrides,
  }
}

describe('useDirectory', () => {
  it('loads images for the requested path', async () => {
    const images = [makeImage('/a/1.jpg'), makeImage('/a/2.jpg')]
    const api = makeApi({ loadDirectory: vi.fn(async () => images) })
    const { result } = renderHook(() => useDirectory({ api }))

    await act(async () => {
      await result.current.loadDirectory('/a')
    })

    expect(result.current.images).toEqual(images)
    expect(result.current.directoryPath).toBe('/a')
    expect(result.current.isLoading).toBe(false)
    expect(result.current.error).toBe('')
  })

  it('drops a stale result when a newer load supersedes it', async () => {
    const oldImages = [makeImage('/old/1.jpg')]
    const newImages = [makeImage('/new/1.jpg'), makeImage('/new/2.jpg')]
    const oldRequest = deferred<ImageItem[]>()
    const newRequest = deferred<ImageItem[]>()
    const api = makeApi({
      loadDirectory: vi
        .fn()
        .mockImplementationOnce(() => oldRequest.promise)
        .mockImplementationOnce(() => newRequest.promise),
    })
    const { result } = renderHook(() => useDirectory({ api }))

    let staleCall: Promise<void>
    let freshCall: Promise<void>
    act(() => {
      staleCall = result.current.loadDirectory('/old')
      freshCall = result.current.loadDirectory('/new')
    })

    // Resolve the newer request first, then the stale one — the stale result
    // must not overwrite the newer state.
    await act(async () => {
      newRequest.resolve(newImages)
      await freshCall
    })
    await act(async () => {
      oldRequest.resolve(oldImages)
      await staleCall
    })

    expect(result.current.images).toEqual(newImages)
    expect(result.current.directoryPath).toBe('/new')
  })

  it('sets an error when the directory does not exist', async () => {
    const api = makeApi({ loadDirectory: vi.fn(async () => null) })
    const { result } = renderHook(() => useDirectory({ api }))

    await act(async () => {
      await result.current.loadDirectory('/missing')
    })

    expect(result.current.error).toBe('Directory not found or inaccessible.')
    expect(result.current.images).toEqual([])
  })

  it('keeps the selection on the preferred file when given', async () => {
    const images = [makeImage('/a/1.jpg'), makeImage('/a/2.jpg'), makeImage('/a/3.jpg')]
    const api = makeApi({ loadDirectory: vi.fn(async () => images) })
    const { result } = renderHook(() => useDirectory({ api }))

    await act(async () => {
      await result.current.loadDirectory('/a', '/a/3.jpg')
    })

    expect(result.current.selectedIndex).toBe(2)
  })

  it('requires a path when none is set', async () => {
    const api = makeApi()
    const { result } = renderHook(() => useDirectory({ api }))

    await act(async () => {
      await result.current.loadDirectory()
    })

    expect(api.loadDirectory).not.toHaveBeenCalled()
    expect(result.current.error).toBe('Enter or choose a folder path.')
  })

  it('fills dimensions lazily after the scan resolves', async () => {
    const images = [makeImage('/a/1.jpg', false), makeImage('/a/2.jpg', false)]
    const api = makeApi({ loadDirectory: vi.fn(async () => images) })
    const { result } = renderHook(() => useDirectory({ api }))

    await act(async () => {
      await result.current.loadDirectory('/a')
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(api.loadDimensions).toHaveBeenCalledWith(['/a/1.jpg', '/a/2.jpg'])
    expect(result.current.images[0]).toMatchObject({ width: 1920, height: 1080, resolution: 1920 * 1080 })
  })

  it('skips dimension loading for items that already have them', async () => {
    const images = [makeImage('/a/1.jpg', true)]
    const api = makeApi({ loadDirectory: vi.fn(async () => images) })
    const { result } = renderHook(() => useDirectory({ api }))

    await act(async () => {
      await result.current.loadDirectory('/a')
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(api.loadDimensions).not.toHaveBeenCalled()
  })
})
