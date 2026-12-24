import { describe, it, expect, vi } from 'vitest'
import { createPreviewWarmer, type WarmerDeps, type WarmItem } from '../../electron/warming.js'
import { TIER_BACKGROUND } from '../../electron/scheduler.js'

function item(path: string): WarmItem {
  return { path, mtime: 1000, size: 2048 }
}

function makeDeps(overrides: Partial<WarmerDeps> = {}) {
  const generated: string[] = []
  const deps: WarmerDeps = {
    hasPreviewByIdentity: vi.fn(async () => false),
    scheduleDecode: vi.fn(<T>(_tier: number, run: () => Promise<T>) => run()) as unknown as WarmerDeps['scheduleDecode'],
    getPreviewJpeg: vi.fn(async (filePath: string) => {
      generated.push(filePath)
      return Buffer.from('jpeg')
    }),
    ...overrides,
  }
  return { deps, generated }
}

// The walk is fire-and-forget internally; flushing microtasks a few times
// lets it run to completion when all mocked work resolves immediately.
async function flush(rounds = 50) {
  for (let i = 0; i < rounds; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

describe('preview warmer', () => {
  it('generates previews for uncached items in list order', async () => {
    const { deps, generated } = makeDeps()
    createPreviewWarmer(deps).warm([item('/a.jpg'), item('/b.jpg'), item('/c.jpg')])
    await flush()

    expect(generated).toEqual(['/a.jpg', '/b.jpg', '/c.jpg'])
    expect(deps.scheduleDecode).toHaveBeenCalledWith(TIER_BACKGROUND, expect.any(Function))
  })

  it('skips items whose preview already exists without generating', async () => {
    const { deps, generated } = makeDeps({
      hasPreviewByIdentity: vi.fn(async (filePath: string) => filePath === '/b.jpg'),
    })
    createPreviewWarmer(deps).warm([item('/a.jpg'), item('/b.jpg'), item('/c.jpg')])
    await flush()

    expect(generated).toEqual(['/a.jpg', '/c.jpg'])
  })

  it('never touches the original file for existence checks — identity only', async () => {
    const { deps } = makeDeps()
    createPreviewWarmer(deps).warm([item('/a.jpg')])
    await flush()

    expect(deps.hasPreviewByIdentity).toHaveBeenCalledWith('/a.jpg', 1000, 2048)
  })

  it('a superseding warm call cancels the previous walk', async () => {
    // Gate the existence check of the second item so the walk is parked
    // mid-walk when the superseding call arrives: the first item has already
    // been submitted, the second never is.
    let release = (): void => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const { deps, generated } = makeDeps({
      hasPreviewByIdentity: vi.fn(async (filePath: string) => {
        if (filePath === '/first-2.jpg') {
          await gate
        }
        return false
      }),
      getPreviewJpeg: vi.fn(async (filePath: string) => {
        generated.push(filePath)
        return Buffer.from('jpeg')
      }),
    })
    const warmer = createPreviewWarmer(deps)

    warmer.warm([item('/first-1.jpg'), item('/first-2.jpg')])
    await flush(2)
    warmer.warm([item('/second-1.jpg')])
    release()
    await flush()

    // The first walk noticed its generation was stale right after the gated
    // existence check: first-2 is never generated.
    expect(generated).not.toContain('/first-2.jpg')
    expect(generated).toContain('/second-1.jpg')
  })

  it('keeps walking when individual generations fail', async () => {
    const { deps, generated } = makeDeps({
      getPreviewJpeg: vi.fn(async (filePath: string) => {
        generated.push(filePath)
        if (filePath === '/bad.jpg') {
          throw new Error('undecodable')
        }
        return Buffer.from('jpeg')
      }),
    })
    createPreviewWarmer(deps).warm([item('/bad.jpg'), item('/good.jpg')])
    await flush()

    expect(generated).toEqual(['/bad.jpg', '/good.jpg'])
  })

  it('treats a failing existence check as a cache miss and generates', async () => {
    const { deps, generated } = makeDeps({
      hasPreviewByIdentity: vi.fn(async () => {
        throw new Error('cache dir gone')
      }),
    })
    createPreviewWarmer(deps).warm([item('/a.jpg')])
    await flush()

    expect(generated).toEqual(['/a.jpg'])
  })

  it('batches generation up to the in-flight cap — parallel, never unbounded', async () => {
    let concurrent = 0
    let maxConcurrent = 0
    const { deps } = makeDeps({
      getPreviewJpeg: vi.fn(async () => {
        concurrent++
        maxConcurrent = Math.max(maxConcurrent, concurrent)
        await new Promise((resolve) => setTimeout(resolve, 5))
        concurrent--
        return Buffer.from('jpeg')
      }),
    })
    const items = Array.from({ length: 8 }, (_, i) => item(`/a/${i}.jpg`))
    createPreviewWarmer(deps).warm(items)
    await flush()

    // The round-2 finding was serialisation: one item at a time, so the
    // scheduler's background lanes sat idle. Batching must overlap work up
    // to the cap and no further.
    expect(maxConcurrent).toBeGreaterThan(1)
    expect(maxConcurrent).toBeLessThanOrEqual(4)
  })

  it('memoises existence checks so a re-walk costs nothing', async () => {
    const { deps } = makeDeps()
    const warmer = createPreviewWarmer(deps)
    warmer.warm([item('/a.jpg'), item('/b.jpg')])
    await flush()
    warmer.warm([item('/a.jpg'), item('/b.jpg')])
    await flush()

    expect(deps.hasPreviewByIdentity).toHaveBeenCalledTimes(2)
  })

  it('a completed generation updates the memo — re-walks do not re-submit it', async () => {
    // The existence memo captures a negative BEFORE generation runs; without
    // the completion update, every re-walk after a navigation re-submits a
    // generation for exactly the files warming itself produced.
    const { deps, generated } = makeDeps()
    const warmer = createPreviewWarmer(deps)
    warmer.warm([item('/a.jpg')])
    await flush()
    expect(generated).toEqual(['/a.jpg'])

    generated.length = 0
    warmer.warm([item('/a.jpg')])
    await flush()
    expect(generated).toEqual([])
    expect(deps.getPreviewJpeg).toHaveBeenCalledTimes(1)
  })

  it('a failed generation is NOT memoised — the next re-walk retries', async () => {
    // Transient decode failures (a network hiccup mid-read) must not
    // permanently blacklist the file for the rest of the session.
    const { deps } = makeDeps({
      getPreviewJpeg: vi.fn(async () => null),
    })
    const warmer = createPreviewWarmer(deps)
    warmer.warm([item('/a.jpg')])
    await flush()
    warmer.warm([item('/a.jpg')])
    await flush()

    expect(deps.getPreviewJpeg).toHaveBeenCalledTimes(2)
  })
})
