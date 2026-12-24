import { describe, it, expect, vi, beforeEach } from 'vitest'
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

type ApiType = NonNullable<typeof window.pictureBrowserAPI>

// Typed as the FULL API surface: when the real API grows a member, the type
// error appears here at the factory rather than at every renderHook call —
// the drift this file had when menu actions and warming shipped.
function makeApi(overrides: Partial<ApiType> = {}): ApiType {
  return {
    pickDirectory: vi.fn(async () => null),
    pickImageFile: vi.fn(async () => null),
    loadDirectory: vi.fn(async () => [] as ImageItem[]),
    loadMetadata: vi.fn(async () => [] as Array<{ path: string; size: number; modifiedTime: number; width: number | null; height: number | null }>),
    loadDimensions: vi.fn(async (paths: string[]) =>
      paths.map((path) => ({ path, width: 1920, height: 1080 }))
    ),
    warmPreviews: vi.fn(async () => {}),
    toggleFullscreen: vi.fn(async () => false),
    isFullscreen: vi.fn(async () => false),
    getInitialFilePath: vi.fn(async () => null),
    getVersion: vi.fn(async () => '1.0.0-test'),
    getPathForFile: vi.fn(() => '/mock/file'),
    readTagIndex: vi.fn(async () => null),
    onFileOpenedFromAssociation: vi.fn(() => () => {}),
    onMenuAction: vi.fn(() => () => {}),
    ...overrides,
  }
}

describe('useDirectory', () => {
  beforeEach(() => {
    localStorage.clear()
  })
  it('restores the last opened folder on startup when no file was passed', async () => {
    const images = [makeImage('/last/1.jpg')]
    const api = makeApi({ loadDirectory: vi.fn(async () => images) })
    localStorage.setItem('pictureBrowser.lastFolder', '/last')

    renderHook(() => useDirectory({ api }))

    await vi.waitFor(() => {
      expect(api.loadDirectory).toHaveBeenCalledWith('/last')
    })
  })

  it('does not restore the last folder when launched with a file', async () => {
    const images = [makeImage('/initial/1.jpg')]
    const api = makeApi({
      loadDirectory: vi.fn(async () => images),
      getInitialFilePath: vi.fn(async () => '/initial/1.jpg'),
    })
    localStorage.setItem('pictureBrowser.lastFolder', '/last')

    renderHook(() => useDirectory({ api }))

    await vi.waitFor(() => {
      expect(api.loadDirectory).toHaveBeenCalledWith('/initial')
    })
    expect(api.loadDirectory).not.toHaveBeenCalledWith('/last')
  })

  it('loads the folder even when the tag index read fails', async () => {
    const images = [makeImage('/a/1.jpg')]
    const api = makeApi({
      loadDirectory: vi.fn(async () => images),
      readTagIndex: vi.fn(async () => {
        throw new Error('corrupt _tags.json')
      }),
    })
    const { result } = renderHook(() => useDirectory({ api }))

    await act(async () => {
      await result.current.loadDirectory('/a')
    })

    // The folder load succeeds — the tag index is auxiliary data.
    expect(result.current.images).toHaveLength(1)
    expect(result.current.error).toBe('')
    expect(result.current.tagIndex).toBeNull()
  })

  it('persists the folder path on successful loads', async () => {
    const images = [makeImage('/a/1.jpg')]
    const api = makeApi({ loadDirectory: vi.fn(async () => images) })
    const { result } = renderHook(() => useDirectory({ api }))

    await act(async () => {
      await result.current.loadDirectory('/a')
    })

    expect(localStorage.getItem('pictureBrowser.lastFolder')).toBe('/a')
  })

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

  it('preserves the current session when a load fails', async () => {
    const images = [makeImage('/a/1.jpg'), makeImage('/a/2.jpg')]
    let failNext = false
    const api = makeApi({
      loadDirectory: vi.fn(async () => (failNext ? null : images)),
    })
    const { result } = renderHook(() => useDirectory({ api }))

    await act(async () => {
      await result.current.loadDirectory('/a')
    })
    expect(result.current.images).toHaveLength(2)

    // A typo or unplugged drive must not destroy what the user is browsing.
    failNext = true
    await act(async () => {
      await result.current.loadDirectory('/missing')
    })

    expect(result.current.error).toBe('Directory not found or inaccessible.')
    expect(result.current.images).toHaveLength(2)
  })

  it('notifies onLoaded with the path that was loaded', async () => {
    const images = [makeImage('/a/1.jpg')]
    const onLoaded = vi.fn()
    const api = makeApi({ loadDirectory: vi.fn(async () => images) })
    const { result } = renderHook(() => useDirectory({ api, onLoaded }))

    await act(async () => {
      await result.current.loadDirectory('/a')
    })

    expect(onLoaded).toHaveBeenCalledWith('/a')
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

  it('merges streamed metadata (stats and cached dims) into the skeleton scan', async () => {
    const images = [makeImage('/a/1.jpg', false), makeImage('/a/2.jpg', false)]
    const api = makeApi({
      loadDirectory: vi.fn(async () => images),
      loadMetadata: vi.fn(async (paths: string[]) =>
        paths.map((path) => ({ path, size: 4096, modifiedTime: 1700000000000, width: 6000, height: 4000 }))
      ),
    })
    const { result } = renderHook(() => useDirectory({ api }))

    await act(async () => {
      await result.current.loadDirectory('/a')
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(api.loadMetadata).toHaveBeenCalledWith(['/a/1.jpg', '/a/2.jpg'])
    expect(result.current.images[0]).toMatchObject({
      size: 4096,
      modifiedTime: 1700000000000,
      width: 6000,
      height: 4000,
      resolution: 6000 * 4000,
    })
    // Cache hits mean no header reads at all.
    expect(api.loadDimensions).not.toHaveBeenCalled()
  })

  it('falls back to header reads only for files the metadata cache missed', async () => {
    const images = [makeImage('/a/1.jpg', false), makeImage('/a/2.jpg', false)]
    const api = makeApi({
      loadDirectory: vi.fn(async () => images),
      loadMetadata: vi.fn(async (paths: string[]) =>
        paths.map((path) => ({
          path,
          size: 4096,
          modifiedTime: 1700000000000,
          width: path.endsWith('1.jpg') ? 6000 : null,
          height: path.endsWith('1.jpg') ? 4000 : null,
        }))
      ),
    })
    const { result } = renderHook(() => useDirectory({ api }))

    await act(async () => {
      await result.current.loadDirectory('/a')
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })

    // Only the cache miss goes through the slow header-read path.
    expect(api.loadDimensions).toHaveBeenCalledWith(['/a/2.jpg'])
    expect(result.current.images[1]).toMatchObject({ width: 1920, height: 1080, resolution: 1920 * 1080 })
  })
})
