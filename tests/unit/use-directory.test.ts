import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useDirectory } from '../../src/hooks/useDirectory'
import type { DirectoryLoadResult, ImageItem } from '../../src/types'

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

// Discriminated load-result helpers: the main process now reports WHY a load
// failed, so mocks must speak the same shape.
const ok = (images: ImageItem[]) => ({ ok: true as const, images })
const fail = (message: string) => ({ ok: false as const, code: 'scan-failed', message })

// Typed as the FULL API surface: when the real API grows a member, the type
// error appears here at the factory rather than at every renderHook call —
// the drift this file had when menu actions and warming shipped.
function makeApi(overrides: Partial<ApiType> = {}): ApiType {
  return {
    pickDirectory: vi.fn(async () => null),
    pickImageFile: vi.fn(async () => null),
    loadDirectory: vi.fn(async () => ok([])),
    loadMetadata: vi.fn(async () => [] as Array<{ path: string; size: number; modifiedTime: number; width: number | null; height: number | null; mimeType: string; isAnimated: boolean }>),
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
    onDirectoryChanged: vi.fn(() => () => {}),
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
    const api = makeApi({ loadDirectory: vi.fn(async () => ok(images)) })
    localStorage.setItem('pictureBrowser.lastFolder', '/last')

    renderHook(() => useDirectory({ api }))

    await vi.waitFor(() => {
      expect(api.loadDirectory).toHaveBeenCalledWith('/last')
    })
  })

  it('does not restore the last folder when launched with a file', async () => {
    const images = [makeImage('/initial/1.jpg')]
    const api = makeApi({
      loadDirectory: vi.fn(async () => ok(images)),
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
      loadDirectory: vi.fn(async () => ok(images)),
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
    const api = makeApi({ loadDirectory: vi.fn(async () => ok(images)) })
    const { result } = renderHook(() => useDirectory({ api }))

    await act(async () => {
      await result.current.loadDirectory('/a')
    })

    expect(localStorage.getItem('pictureBrowser.lastFolder')).toBe('/a')
  })

  it('loads images for the requested path', async () => {
    const images = [makeImage('/a/1.jpg'), makeImage('/a/2.jpg')]
    const api = makeApi({ loadDirectory: vi.fn(async () => ok(images)) })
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
    const oldRequest = deferred<DirectoryLoadResult>()
    const newRequest = deferred<DirectoryLoadResult>()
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
      newRequest.resolve(ok(newImages))
      await freshCall
    })
    await act(async () => {
      oldRequest.resolve(ok(oldImages))
      await staleCall
    })

    expect(result.current.images).toEqual(newImages)
    expect(result.current.directoryPath).toBe('/new')
  })

  it('sets an error when the directory does not exist', async () => {
    const api = makeApi({ loadDirectory: vi.fn(async () => fail('The selected path is not a directory.')) })
    const { result } = renderHook(() => useDirectory({ api }))

    await act(async () => {
      await result.current.loadDirectory('/missing')
    })

    expect(result.current.error).toBe('The selected path is not a directory.')
    expect(result.current.images).toEqual([])
  })

  it('surfaces the main process failure message verbatim', async () => {
    // The discriminated result exists so the banner can say WHY: a bare null
    // collapsed "not a directory", "permission denied" and "gone" together.
    const api = makeApi({ loadDirectory: vi.fn(async () => fail('Permission denied.')) })
    const { result } = renderHook(() => useDirectory({ api }))

    await act(async () => {
      await result.current.loadDirectory('/locked')
    })

    expect(result.current.error).toBe('Permission denied.')
  })

  it('preserves the current session when a load fails', async () => {
    const images = [makeImage('/a/1.jpg'), makeImage('/a/2.jpg')]
    let failNext = false
    const api = makeApi({
      loadDirectory: vi.fn(async () => (failNext ? fail('The selected path is not a directory.') : ok(images))),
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

    expect(result.current.error).toBe('The selected path is not a directory.')
    expect(result.current.images).toHaveLength(2)
  })

  it('notifies onLoaded with the path that was loaded', async () => {
    const images = [makeImage('/a/1.jpg')]
    const onLoaded = vi.fn()
    const api = makeApi({ loadDirectory: vi.fn(async () => ok(images)) })
    const { result } = renderHook(() => useDirectory({ api, onLoaded }))

    await act(async () => {
      await result.current.loadDirectory('/a')
    })

    expect(onLoaded).toHaveBeenCalledWith('/a')
  })

  it('keeps the selection on the preferred file when given', async () => {
    const images = [makeImage('/a/1.jpg'), makeImage('/a/2.jpg'), makeImage('/a/3.jpg')]
    const api = makeApi({ loadDirectory: vi.fn(async () => ok(images)) })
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
      loadDirectory: vi.fn(async () => ok(images)),
      loadMetadata: vi.fn(async (paths: string[]) =>
        paths.map((path) => ({
          path,
          size: 4096,
          modifiedTime: 1700000000000,
          width: 6000,
          height: 4000,
          mimeType: 'image/jpeg',
          isAnimated: false,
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
    })

    expect(api.loadMetadata).toHaveBeenCalledWith(['/a/1.jpg', '/a/2.jpg'])
    expect(result.current.images[0]).toMatchObject({
      size: 4096,
      modifiedTime: 1700000000000,
      width: 6000,
      height: 4000,
      resolution: 6000 * 4000,
      mimeType: 'image/jpeg',
      isAnimated: false,
    })
    // Cache hits mean no header reads at all.
    expect(api.loadDimensions).not.toHaveBeenCalled()
  })

  it('falls back to header reads only for files the metadata cache missed', async () => {
    const images = [makeImage('/a/1.jpg', false), makeImage('/a/2.jpg', false)]
    const api = makeApi({
      loadDirectory: vi.fn(async () => ok(images)),
      loadMetadata: vi.fn(async (paths: string[]) =>
        paths.map((path) => ({
          path,
          size: 4096,
          modifiedTime: 1700000000000,
          width: path.endsWith('1.jpg') ? 6000 : null,
          height: path.endsWith('1.jpg') ? 4000 : null,
          mimeType: 'image/jpeg',
          isAnimated: false,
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

  describe('file watching', () => {
    function captureWatcherCallback(api: ApiType): { fire: () => void } {
      const registered = (api.onDirectoryChanged as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as (() => void) | undefined
      return { fire: () => registered?.() }
    }

    it('reloads the loaded folder when a change event arrives, preserving selection by path', async () => {
      const images = [makeImage('/a/1.jpg'), makeImage('/a/2.jpg')]
      const api = makeApi({ loadDirectory: vi.fn(async () => ok(images)) })
      const { result } = renderHook(() => useDirectory({ api }))

      // Settle the mount-effect chain (initial-path check + lastFolder
      // restore) before driving loads manually — otherwise the restore can
      // read the path this test's own first load persists and fire a
      // spurious one-arg reload, corrupting the call accounting.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0))
      })

      await act(async () => {
        await result.current.loadDirectory('/a')
      })
      act(() => {
        result.current.setSelectedIndex(1)
      })
      const callsBefore = (api.loadDirectory as ReturnType<typeof vi.fn>).mock.calls.length

      await act(async () => {
        captureWatcherCallback(api).fire()
        await new Promise((resolve) => setTimeout(resolve, 20))
      })

      const calls = (api.loadDirectory as ReturnType<typeof vi.fn>).mock.calls
      expect(calls.length).toBe(callsBefore + 1)
      // Selection preservation is observable in the state, not the mock:
      // the preferred path is internal to the hook and never crosses IPC.
      // Without it the reload would reset the selection to index 0.
      expect(result.current.selectedIndex).toBe(1)
    })

    it('ignores change events before any folder has loaded', async () => {
      const api = makeApi()
      renderHook(() => useDirectory({ api }))
      await act(async () => {
        await Promise.resolve()
      })
      const callsBefore = (api.loadDirectory as ReturnType<typeof vi.fn>).mock.calls.length

      await act(async () => {
        captureWatcherCallback(api).fire()
        await Promise.resolve()
      })

      expect((api.loadDirectory as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callsBefore)
    })

    it('coalesces events during an in-flight load into one trailing reload', async () => {
      const images = [makeImage('/a/1.jpg')]
      const gate = deferred<DirectoryLoadResult>()
      const loadMock = vi.fn()
      loadMock.mockImplementationOnce(async () => ok(images))
      loadMock.mockImplementationOnce(() => gate.promise)
      loadMock.mockImplementation(async () => ok(images))
      const api = makeApi({ loadDirectory: loadMock })
      const { result } = renderHook(() => useDirectory({ api }))

      // Settle the mount chain first — see the first watcher test.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0))
      })

      // First load completes, arming the state.
      await act(async () => {
        await result.current.loadDirectory('/a')
      })
      expect(loadMock.mock.calls.length).toBe(1)

      // Start a reload that hangs in flight.
      let inflight: Promise<void> = Promise.resolve()
      act(() => {
        inflight = result.current.loadDirectory('/a')
      })
      expect(loadMock.mock.calls.length).toBe(2)

      // Two events arrive mid-flight — they must coalesce.
      act(() => {
        captureWatcherCallback(api).fire()
        captureWatcherCallback(api).fire()
      })

      // Let the in-flight load finish.
      await act(async () => {
        gate.resolve(ok(images))
        await inflight
        await Promise.resolve()
        await Promise.resolve()
      })

      // Exactly ONE trailing reload, not two.
      expect(loadMock.mock.calls.length).toBe(3)
    })

    it('reloads for an event arriving just after a load completes — no stale in-flight window', async () => {
      // Regression: in-flight-ness was derived from render-synced state,
      // which lags actual load completion. An event in that window set the
      // coalescing flag for a load that no longer existed, and the change
      // never appeared on screen.
      const images = [makeImage('/a/1.jpg')]
      const api = makeApi({ loadDirectory: vi.fn(async () => ok(images)) })
      const { result } = renderHook(() => useDirectory({ api }))

      // Settle the mount chain first — see the first watcher test.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0))
      })

      await act(async () => {
        await result.current.loadDirectory('/a')
      })
      const callsBefore = (api.loadDirectory as ReturnType<typeof vi.fn>).mock.calls.length

      // Fire immediately — before any render/effect pass could sync refs.
      await act(async () => {
        captureWatcherCallback(api).fire()
        await Promise.resolve()
        await Promise.resolve()
        await Promise.resolve()
      })

      expect((api.loadDirectory as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callsBefore + 1)

      // And the coalescing flag must not be left set: a second event after
      // that reload settles must trigger its own reload, not be absorbed.
      await act(async () => {
        await Promise.resolve()
        await Promise.resolve()
      })
      const settled = (api.loadDirectory as ReturnType<typeof vi.fn>).mock.calls.length
      await act(async () => {
        captureWatcherCallback(api).fire()
        await Promise.resolve()
        await Promise.resolve()
      })
      expect((api.loadDirectory as ReturnType<typeof vi.fn>).mock.calls.length).toBe(settled + 1)
    })

    it('coalesces an event arriving during a DIFFERENT folder load into a trailing reload of the loaded folder', async () => {
      // The in-flight load is for /b while /a is what is loaded on screen.
      // The event must not reload /b twice nor target the in-flight path:
      // once /b settles, the trailing reload settles on /a, the folder the
      // user is actually browsing.
      const aImages = [makeImage('/a/1.jpg')]
      const bImages = [makeImage('/b/1.jpg')]
      const gate = deferred<DirectoryLoadResult>()
      const loadMock = vi.fn()
      loadMock.mockImplementationOnce(async () => ok(aImages))
      loadMock.mockImplementationOnce(() => gate.promise)
      loadMock.mockImplementation(async () => ok(aImages))
      const api = makeApi({ loadDirectory: loadMock })
      const { result } = renderHook(() => useDirectory({ api }))

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      await act(async () => {
        await result.current.loadDirectory('/a')
      })

      let inflight: Promise<void> = Promise.resolve()
      act(() => {
        inflight = result.current.loadDirectory('/b')
      })
      act(() => {
        captureWatcherCallback(api).fire()
      })
      await act(async () => {
        gate.resolve(ok(bImages))
        await inflight
        await Promise.resolve()
        await Promise.resolve()
      })

      const calls = (loadMock as ReturnType<typeof vi.fn>).mock.calls
      expect(calls.length).toBe(3)
      expect(calls[2][0]).toBe('/a')
    })
  })
})
