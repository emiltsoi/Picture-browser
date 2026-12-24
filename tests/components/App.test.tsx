import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import App from '../../src/App'
import type { DirectoryLoadResult, ImageItem } from '../../src/types'

function makeImage(path: string): ImageItem {
  return {
    path,
    name: path.split(/[\\/]/).pop() ?? path,
    size: 2048,
    modifiedTime: 1000,
    width: 4000,
    height: 3000,
    resolution: 12000000,
    mimeType: 'image/jpeg',
    isAnimated: false,
    metadataPending: false,
  }
}

type ApiType = NonNullable<typeof window.pictureBrowserAPI>

function makeApi(overrides: Partial<ApiType> = {}): ApiType {
  return {
    pickDirectory: vi.fn(async () => null),
    pickImageFile: vi.fn(async () => null),
    loadDirectory: vi.fn(async () => ({ ok: true as const, images: [makeImage('/a/1.jpg'), makeImage('/a/2.jpg')] })),
    loadMetadata: vi.fn(async (paths: string[]) =>
      paths.map((path) => ({
        path,
        size: 2048,
        modifiedTime: 1000,
        width: 4000,
        height: 3000,
        mimeType: 'image/jpeg',
        isAnimated: false,
      })),
    ),
    loadDimensions: vi.fn(async (paths: string[]) => paths.map((path) => ({ path, width: 4000, height: 3000 }))),
    warmPreviews: vi.fn(async () => {}),
    toggleFullscreen: vi.fn(async () => false),
    isFullscreen: vi.fn(async () => false),
    getInitialFilePath: vi.fn(async () => null),
    getVersion: vi.fn(async () => '1.4.4-test'),
    getPathForFile: vi.fn(() => '/a/1.jpg'),
    readTagIndex: vi.fn(async () => null),
    onFileOpenedFromAssociation: vi.fn(() => () => {}),
    onDirectoryChanged: vi.fn(() => () => {}),
    onMenuAction: vi.fn(() => () => {}),
    ...overrides,
  }
}

describe('App composition', () => {
  let api: ApiType

  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('pictureBrowser.lastFolder', '/a')
    api = makeApi()
    window.pictureBrowserAPI = api
    document.title = 'Picture Browser'
  })

  afterEach(() => {
    delete window.pictureBrowserAPI
  })

  it('loads the restored folder on mount and shows the first image', async () => {
    localStorage.setItem('pictureBrowser.lastFolder', '/a')
    render(<App />)
    await waitFor(() => {
      expect(api.loadDirectory).toHaveBeenCalledWith('/a')
    })
    await waitFor(() => {
      expect(document.title).toBe('1.jpg — Picture Browser')
    })
  })

  it('arrow keys navigate the filtered list', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByText('1 / 2')).toBeTruthy())
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    await waitFor(() => expect(screen.getByText('2 / 2')).toBeTruthy())
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    await waitFor(() => expect(screen.getByText('1 / 2')).toBeTruthy())
  })

  it('Home and End jump to the ends', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByText('1 / 2')).toBeTruthy())
    fireEvent.keyDown(window, { key: 'End' })
    await waitFor(() => expect(screen.getByText('2 / 2')).toBeTruthy())
    fireEvent.keyDown(window, { key: 'Home' })
    await waitFor(() => expect(screen.getByText('1 / 2')).toBeTruthy())
  })

  it('a modal owns the keyboard: F1 opens help and Space stops reaching the slideshow', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByText('1 / 2')).toBeTruthy())
    fireEvent.keyDown(window, { key: 'F1' })
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy())
    fireEvent.keyDown(window, { key: ' ' })
    expect(screen.queryByText('Slideshow playing')).toBeNull()
  })

  it('modified combos do not trigger bare-key bindings', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByText('1 / 2')).toBeTruthy())
    fireEvent.keyDown(window, { key: 'f', ctrlKey: true })
    fireEvent.keyDown(window, { key: 'p', altKey: true })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByText('Slideshow playing')).toBeNull()
  })

  it('dropping an image opens its folder with that file preferred', async () => {
    render(<App />)
    await waitFor(() => expect(api.loadDirectory).toHaveBeenCalled())
    const loadMock = api.loadDirectory as unknown as ReturnType<typeof vi.fn>
    const callsBefore = loadMock.mock.calls.length
    const shell = document.querySelector('.app-shell') as HTMLElement
    // happy-dom's DragEvent init ignores dataTransfer, so build the event by
    // hand and attach the transfer the handler reads.
    api.getPathForFile = vi.fn(() => '/a/2.jpg')
    const dropEvent = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(dropEvent, 'dataTransfer', {
      value: { files: [{ name: '2.jpg' }], dropEffect: 'none' },
    })
    shell.dispatchEvent(dropEvent)
    await waitFor(() => expect(loadMock.mock.calls.length).toBe(callsBefore + 1))
    expect(loadMock.mock.calls[callsBefore][0]).toBe('/a')
    // The preferred file never crosses IPC — it is consumed inside the hook,
    // so the observable effect is the selection landing on the dropped file.
    await waitFor(() => expect(screen.getByText('2 / 2')).toBeTruthy())
  })

  it('shows a loading state instead of the cold-start copy while a folder loads', async () => {
    let release: (value: DirectoryLoadResult) => void = () => {}
    api = makeApi({
      loadDirectory: vi.fn(
        () =>
          new Promise<DirectoryLoadResult>((resolve) => {
            release = resolve
          }),
      ),
    })
    window.pictureBrowserAPI = api
    localStorage.setItem('pictureBrowser.lastFolder', '/a')
    render(<App />)
    await waitFor(() => expect(screen.getByText('Loading folder…')).toBeTruthy())
    await act(async () => {
      release({ ok: true, images: [makeImage('/a/1.jpg')] })
    })
    await waitFor(() => expect(screen.queryByText('Loading folder…')).toBeNull())
  })

  it('a failed load reports the main process message and keeps the session', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByText('1 / 2')).toBeTruthy())
    const loadMock = api.loadDirectory as unknown as ReturnType<typeof vi.fn>
    loadMock.mockResolvedValueOnce({ ok: false, code: 'scan-failed', message: 'Permission denied.' })
    fireEvent.click(screen.getByRole('button', { name: /refresh/i }))
    await waitFor(() => expect(screen.getByText('Permission denied.')).toBeTruthy())
    expect(screen.getByText('1 / 2')).toBeTruthy()
  })
})
