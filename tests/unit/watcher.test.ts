import { describe, it, expect, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createDirectoryWatcher } from '../../electron/watcher'

// Real filesystem, real fs.watch — the behavior under test IS the operating
// system's file-watching semantics; mocking it would test nothing.
const tmpDirs: string[] = []

function makeTmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-watch-test-'))
  tmpDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tmpDirs.length) {
    const dir = tmpDirs.pop()
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }
})

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

describe('createDirectoryWatcher', () => {
  it('fires the callback after a filesystem change, debounced', async () => {
    const dir = makeTmpDir()
    let calls = 0
    const watcher = createDirectoryWatcher(() => {
      calls++
    }, 40)
    watcher.watch(dir)

    fs.writeFileSync(path.join(dir, 'new-file.jpg'), 'x')
    // Not yet — the trailing edge hasn't arrived.
    expect(calls).toBe(0)
    await wait(120)
    expect(calls).toBe(1)

    watcher.unwatch()
  })

  it('coalesces a burst of changes into one callback', async () => {
    const dir = makeTmpDir()
    let calls = 0
    const watcher = createDirectoryWatcher(() => {
      calls++
    }, 60)
    watcher.watch(dir)

    // Batch operation: many files at once.
    for (let i = 0; i < 8; i++) {
      fs.writeFileSync(path.join(dir, `file-${i}.jpg`), 'x')
    }
    await wait(200)
    expect(calls).toBe(1)

    watcher.unwatch()
  })

  it('stops firing after unwatch', async () => {
    const dir = makeTmpDir()
    let calls = 0
    const watcher = createDirectoryWatcher(() => {
      calls++
    }, 40)
    watcher.watch(dir)
    watcher.unwatch()

    fs.writeFileSync(path.join(dir, 'late.jpg'), 'x')
    await wait(120)
    expect(calls).toBe(0)
  })

  it('replaces the watcher when the path changes, not stacking', async () => {
    const dirA = makeTmpDir()
    const dirB = makeTmpDir()
    let calls = 0
    const watcher = createDirectoryWatcher(() => {
      calls++
    }, 40)
    watcher.watch(dirA)
    watcher.watch(dirB)

    // Changes in the abandoned folder must not fire.
    fs.writeFileSync(path.join(dirA, 'ignored.jpg'), 'x')
    await wait(120)
    expect(calls).toBe(0)

    fs.writeFileSync(path.join(dirB, 'noticed.jpg'), 'x')
    await wait(120)
    expect(calls).toBe(1)

    watcher.unwatch()
  })

  it('survives watching a nonexistent path without throwing', () => {
    const watcher = createDirectoryWatcher(() => {}, 40)
    expect(() => {
      watcher.watch(path.join(os.tmpdir(), 'definitely-does-not-exist-pb-test'))
    }).not.toThrow()
    watcher.unwatch()
  })

  it('treats a same-path watch as a no-op — one handle, one fire', async () => {
    const dir = makeTmpDir()
    let calls = 0
    const watcher = createDirectoryWatcher(() => {
      calls++
    }, 40)
    watcher.watch(dir)
    watcher.watch(dir)
    expect(watcher.watchedPath()).toBe(dir)

    fs.writeFileSync(path.join(dir, 'once.jpg'), 'x')
    await wait(120)
    expect(calls).toBe(1)

    watcher.unwatch()
  })

  it('re-arms the same path after unwatch', async () => {
    const dir = makeTmpDir()
    let calls = 0
    const watcher = createDirectoryWatcher(() => {
      calls++
    }, 40)
    watcher.watch(dir)
    watcher.unwatch()
    expect(watcher.watchedPath()).toBeNull()

    watcher.watch(dir)
    fs.writeFileSync(path.join(dir, 'again.jpg'), 'x')
    await wait(120)
    expect(calls).toBe(1)

    watcher.unwatch()
  })
})
