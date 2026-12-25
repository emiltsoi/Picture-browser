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
    setTitleBarTheme: vi.fn(async () => {}),
    getInitialFilePath: vi.fn(async () => null),
    getVersion: vi.fn(async () => '1.4.4-test'),
    getPathForFile: vi.fn(() => '/a/1.jpg'),
    readTagIndex: vi.fn(async () => null),
    readExif: vi.fn(async () => null),
    copyFilePath: vi.fn(async () => true),
    copyImageToClipboard: vi.fn(async () => true),
    revealInExplorer: vi.fn(async () => true),
    renameFile: vi.fn(async (filePath: string, nextName: string) => {
      const dir = filePath.slice(0, filePath.lastIndexOf('/'))
      return { ok: true as const, newPath: `${dir}/${nextName}`, newName: nextName }
    }),
    trashFile: vi.fn(async () => ({ ok: true as const })),
    startFileDrag: vi.fn(),
    setRecentFolders: vi.fn(async () => {}),
    onOpenRecentFolder: vi.fn(() => () => {}),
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
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2'))
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('2 / 2'))
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2'))
  })

  it('Home and End jump to the ends', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2'))
    fireEvent.keyDown(window, { key: 'End' })
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('2 / 2'))
    fireEvent.keyDown(window, { key: 'Home' })
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2'))
  })

  it('a modal owns the keyboard: F1 opens help and Space stops reaching the slideshow', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2'))
    fireEvent.keyDown(window, { key: 'F1' })
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy())
    fireEvent.keyDown(window, { key: ' ' })
    expect(screen.queryByText('Slideshow playing')).toBeNull()
  })

  it('modified combos do not trigger bare-key bindings', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2'))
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
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('2 / 2'))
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
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2'))
    const loadMock = api.loadDirectory as unknown as ReturnType<typeof vi.fn>
    loadMock.mockResolvedValueOnce({ ok: false, code: 'scan-failed', message: 'Permission denied.' })
    fireEvent.click(screen.getByRole('button', { name: /refresh/i }))
    await waitFor(() => expect(screen.getByText('Permission denied.')).toBeTruthy())
    expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2')
  })

  it('switches theme, persists it, updates dataset.theme, and syncs title bar theme', async () => {
    const setTitleBarTheme = api.setTitleBarTheme as unknown as ReturnType<typeof vi.fn>
    render(<App />)
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2'))

    expect(document.documentElement.dataset.theme).toBe('obsidian')
    expect(setTitleBarTheme).toHaveBeenCalledWith('#111317', '#cbd5e1')

    fireEvent.click(screen.getByRole('button', { name: 'Switch theme' }))
    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('darkroom')
    })
    expect(localStorage.getItem('pictureBrowser.theme')).toBe('"darkroom"')
    expect(setTitleBarTheme).toHaveBeenCalledWith('#141416', '#d4d4d8')
  })

  it('filters images by filename in the sidebar and restores them when cleared', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2'))

    const input = screen.getByRole('textbox', { name: 'Filter by filename' })
    fireEvent.change(input, { target: { value: '2.jpg' } })
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 1'))

    fireEvent.click(screen.getByRole('button', { name: 'Clear filename filter' }))
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('2 / 2'))
  })

  it('toggles sidebar collapse state and persists it', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2'))

    const toggle = screen.getByRole('button', { name: 'Toggle sidebar' })
    const main = document.querySelector('.content-grid') as HTMLElement
    expect(screen.getByRole('complementary', { name: 'Image thumbnail list' })).toBeTruthy()
    expect(main.classList.contains('content-grid-sidebar-collapsed')).toBe(false)

    fireEvent.click(toggle)
    await waitFor(() => {
      expect(screen.queryByRole('complementary', { name: 'Image thumbnail list' })).toBeNull()
    })
    expect(main.classList.contains('content-grid-sidebar-collapsed')).toBe(true)
    expect(localStorage.getItem('pictureBrowser.sidebarCollapsed')).toBe('true')

    fireEvent.click(toggle)
    await waitFor(() => {
      expect(screen.getByRole('complementary', { name: 'Image thumbnail list' })).toBeTruthy()
    })
    expect(localStorage.getItem('pictureBrowser.sidebarCollapsed')).toBe('false')
  })

  it('shows the drop overlay while dragging files and hides it on leave or drop', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2'))

    const shell = document.querySelector('.app-shell') as HTMLElement
    const makeDragEvent = (type: string) => {
      const event = new Event(type, { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'dataTransfer', {
        value: { types: ['Files'], files: [{ name: '1.jpg' }], dropEffect: 'none' },
      })
      return event
    }

    fireEvent(shell, makeDragEvent('dragenter'))
    await waitFor(() => expect(document.querySelector('.drop-overlay')).toBeTruthy())

    // Nested dragenter/dragleave keeps overlay visible until count returns to 0
    fireEvent(shell, makeDragEvent('dragenter'))
    fireEvent(shell, makeDragEvent('dragleave'))
    expect(document.querySelector('.drop-overlay')).toBeTruthy()

    fireEvent(shell, makeDragEvent('dragleave'))
    await waitFor(() => expect(document.querySelector('.drop-overlay')).toBeNull())

    // Drop also dismisses the overlay
    fireEvent(shell, makeDragEvent('dragenter'))
    await waitFor(() => expect(document.querySelector('.drop-overlay')).toBeTruthy())
    fireEvent(shell, makeDragEvent('drop'))
    await waitFor(() => expect(document.querySelector('.drop-overlay')).toBeNull())
  })

  it('toggles the active tag filter when clicking a tag chip in the viewer info bar', async () => {
    api = makeApi({
      readTagIndex: vi.fn(async () => ({
        version: 1,
        totalImages: 2,
        curatedTags: ['landscape', 'portrait'],
        images: {
          '1.jpg': { tags: ['landscape'], ext: '.jpg', sizeKb: 2 },
          '2.jpg': { tags: ['portrait'], ext: '.jpg', sizeKb: 2 },
        },
      })),
    })
    window.pictureBrowserAPI = api
    render(<App />)
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2'))

    const tagBtn = await screen.findByRole('button', { name: 'landscape' })
    expect(tagBtn).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(tagBtn)
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 1'))
    expect(screen.getByRole('button', { name: 'landscape' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'landscape' }))
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2'))
    expect(screen.getByRole('button', { name: 'landscape' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('I key toggles the Photo Info panel and fetches EXIF metadata for the selected image', async () => {
    const readExif = vi.fn(async () => ({
      make: 'SONY',
      model: 'ILCE-7M4',
      lens: 'FE 35mm F1.4 GM',
      focalLength: 35,
      focalLength35mm: null,
      aperture: 2.8,
      shutterSpeed: 0.002,
      iso: 400,
      exposureBias: 0,
      dateTaken: '2024-05-10T14:30:00Z',
      colorSpace: 'sP3C',
      orientation: 1,
    }))
    api = makeApi({ readExif })
    window.pictureBrowserAPI = api
    render(<App />)
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2'))
    expect(readExif).not.toHaveBeenCalled()
    expect(screen.queryByRole('complementary', { name: 'Photo information' })).toBeNull()

    fireEvent.keyDown(window, { key: 'i' })
    await waitFor(() => expect(screen.getByRole('complementary', { name: 'Photo information' })).toBeTruthy())
    expect(readExif).toHaveBeenCalledWith('/a/1.jpg')
    await waitFor(() => expect(screen.getByText('SONY ILCE-7M4')).toBeTruthy())
    expect(screen.getByText('35mm')).toBeTruthy()
    expect(screen.getByText('f/2.8')).toBeTruthy()
    expect(screen.getByText('1/500s')).toBeTruthy()
    expect(screen.getByText('ISO 400')).toBeTruthy()
    expect(screen.getByText('Display P3')).toBeTruthy()

    fireEvent.keyDown(window, { key: 'I' })
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Photo information' })).toBeNull())
  })

  it('/ key expands a collapsed sidebar and focuses the filename filter input', async () => {
    localStorage.setItem('pictureBrowser.sidebarCollapsed', 'true')
    render(<App />)
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2'))
    expect(screen.queryByRole('complementary', { name: 'Image thumbnail list' })).toBeNull()

    fireEvent.keyDown(window, { key: '/' })
    const input = await screen.findByRole('textbox', { name: 'Filter by filename' })
    expect(screen.getByRole('complementary', { name: 'Image thumbnail list' })).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(input))
  })

  it('displays position text in the viewer info bar when the sidebar is collapsed', async () => {
    localStorage.setItem('pictureBrowser.sidebarCollapsed', 'true')
    render(<App />)
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Image thumbnail list' })).toBeNull())
    expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2')
    expect(screen.getByText('1 / 2')).toBeTruthy()
  })

  it('persists recent folders, syncs them to main process, and loads on onOpenRecentFolder', async () => {
    let openRecentCallback: ((folderPath: string) => void) | null = null
    const setRecentFolders = vi.fn(async () => {})
    const loadDirectory = vi.fn(async (dir: string) => ({
      ok: true as const,
      images: [makeImage(`${dir}/1.jpg`), makeImage(`${dir}/2.jpg`)],
    }))
    api = makeApi({
      loadDirectory,
      setRecentFolders,
      onOpenRecentFolder: vi.fn((cb) => {
        openRecentCallback = cb
        return () => {}
      }),
    })
    window.pictureBrowserAPI = api
    render(<App />)

    await waitFor(() => {
      expect(localStorage.getItem('pictureBrowser.recentFolders')).toBe(JSON.stringify(['/a']))
    })
    expect(setRecentFolders).toHaveBeenCalledWith(['/a'])

    expect(openRecentCallback).not.toBeNull()
    act(() => {
      openRecentCallback!('/b')
    })

    await waitFor(() => {
      expect(loadDirectory).toHaveBeenCalledWith('/b')
    })
    await waitFor(() => {
      expect(localStorage.getItem('pictureBrowser.recentFolders')).toBe(JSON.stringify(['/b', '/a']))
    })
    expect(setRecentFolders).toHaveBeenCalledWith(['/b', '/a'])
  })

  it('opens the context menu on stage right-click and copies file path with a toast', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2'))

    const stage = document.querySelector('.viewer-stage') as HTMLElement
    fireEvent.contextMenu(stage, { clientX: 120, clientY: 160 })

    const menu = await screen.findByRole('menu')
    expect(menu).toBeTruthy()

    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy File Path' }))
    await waitFor(() => {
      expect(api.copyFilePath).toHaveBeenCalledWith('/a/1.jpg')
    })
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Copied file path')
    })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('F2 opens Rename Image dialog, calls renameFile, and reloads with the renamed file selected', async () => {
    const loadDirectory = vi.fn()
      .mockResolvedValueOnce({ ok: true as const, images: [makeImage('/a/1.jpg'), makeImage('/a/2.jpg')] })
      .mockResolvedValueOnce({ ok: true as const, images: [makeImage('/a/2.jpg'), makeImage('/a/renamed.jpg')] })
    const renameFile = vi.fn(async () => ({
      ok: true as const,
      newPath: '/a/renamed.jpg',
      newName: 'renamed.jpg',
    }))
    api = makeApi({ loadDirectory, renameFile })
    window.pictureBrowserAPI = api
    render(<App />)
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2'))

    fireEvent.keyDown(window, { key: 'F2' })
    const input = await screen.findByRole('textbox', { name: 'New file name' })
    expect(screen.getByRole('dialog')).toBeTruthy()

    fireEvent.change(input, { target: { value: 'renamed.jpg' } })
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }))

    await waitFor(() => {
      expect(renameFile).toHaveBeenCalledWith('/a/1.jpg', 'renamed.jpg')
    })
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Renamed to renamed.jpg')
    })
    await waitFor(() => {
      expect(document.title).toBe('renamed.jpg — Picture Browser')
    })
  })

  it('Delete calls trashFile, shows toast, and reloads with the next neighbor selected', async () => {
    const loadDirectory = vi.fn()
      .mockResolvedValueOnce({ ok: true as const, images: [makeImage('/a/1.jpg'), makeImage('/a/2.jpg'), makeImage('/a/3.jpg')] })
      .mockResolvedValueOnce({ ok: true as const, images: [makeImage('/a/2.jpg'), makeImage('/a/3.jpg')] })
    const trashFile = vi.fn(async () => ({ ok: true as const }))
    api = makeApi({ loadDirectory, trashFile })
    window.pictureBrowserAPI = api
    render(<App />)
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 3'))

    fireEvent.keyDown(window, { key: 'Delete' })
    await waitFor(() => {
      expect(trashFile).toHaveBeenCalledWith('/a/1.jpg')
    })
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Moved 1.jpg to Trash')
    })
    await waitFor(() => {
      expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2')
      expect(document.title).toBe('2.jpg — Picture Browser')
    })
  })

  it('Ctrl+C copies the image only when focus is outside inputs and there is no text selection', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByLabelText('Image position')).toHaveTextContent('1 / 2'))

    fireEvent.keyDown(document.body, { key: 'c', ctrlKey: true })
    await waitFor(() => {
      expect(api.copyImageToClipboard).toHaveBeenCalledWith('/a/1.jpg')
    })
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Copied image to clipboard')
    })

    const copyMock = api.copyImageToClipboard as unknown as ReturnType<typeof vi.fn>
    copyMock.mockClear()

    const pathInput = screen.getByRole('textbox', { name: 'Folder path' })
    pathInput.focus()
    fireEvent.keyDown(pathInput, { key: 'c', ctrlKey: true })
    expect(copyMock).not.toHaveBeenCalled()
  })
})
