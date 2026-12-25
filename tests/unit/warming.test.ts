import { describe, it, expect, vi } from 'vitest'
import { createPreviewWarmer, type WarmerDeps, type WarmItem } from '../../electron/warming.js'
import { TIER_BACKGROUND } from '../../electron/scheduler.js'

function item(path: string, mtime = 1000, size = 2048): WarmItem {
  return { path, mtime, size }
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

// The walk is fire-and-forget internally; flushing microtasks lets it run to
// completion when all mocked work resolves immediately.
async function flush(rounds = 30) {
  for (let i = 0; i < rounds; i++) {
    await Promise.resolve()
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

  it('skips items with sentinel identity (mtime <= 0 or size <= 0)', async () => {
    const { deps, generated } = makeDeps()
    createPreviewWarmer(deps).warm([
      item('/zero-mtime.jpg', 0, 2048),
      item('/zero-size.jpg', 1000, 0),
      item('/both-zero.jpg', 0, 0),
      item('/valid.jpg', 1000, 2048),
    ])
    await flush()

    expect(generated).toEqual(['/valid.jpg'])
    expect(deps.hasPreviewByIdentity).toHaveBeenCalledTimes(1)
    expect(deps.hasPreviewByIdentity).toHaveBeenCalledWith('/valid.jpg', 1000, 2048)
  })

  it('never touches the original file for existence checks — identity only', async () => {
    const { deps } = makeDeps()
    createPreviewWarmer(deps).warm([item('/a.jpg')])
    await flush()

    expect(deps.hasPreviewByIdentity).toHaveBeenCalledWith('/a.jpg', 1000, 2048)
  })

  it('a superseding warm call cancels the previous walk', async () => {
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

    expect(generated).not.toContain('/first-2.jpg')
    expect(generated).toContain('/second-1.jpg')
  })

  it('cancels stale walk after waking from acquire() and never exceeds MAX_IN_FLIGHT', async () => {
    const resolvers: Array<() => void> = []
    let concurrent = 0
    let maxConcurrent = 0
    const { deps, generated } = makeDeps({
      getPreviewJpeg: vi.fn(async (filePath: string) => {
        generated.push(filePath)
        concurrent++
        maxConcurrent = Math.max(maxConcurrent, concurrent)
        if (filePath.startsWith('/g1/')) {
          await new Promise<void>((resolve) => resolvers.push(resolve))
        }
        concurrent--
        return Buffer.from('jpeg')
      }),
    })
    const warmer = createPreviewWarmer(deps)

    // 5 items saturate MAX_IN_FLIGHT (4) and park item 4 inside acquire().
    warmer.warm(Array.from({ length: 5 }, (_, i) => item(`/g1/${i}.jpg`)))
    await vi.waitFor(() => expect(resolvers).toHaveLength(4))

    // Supersede with generation 2 before releasing generation 1.
    warmer.warm([item('/g2/0.jpg')])
    while (resolvers.length > 0) {
      resolvers.shift()!()
    }
    await flush()

    expect(generated).not.toContain('/g1/4.jpg')
    expect(generated).toContain('/g2/0.jpg')
    expect(maxConcurrent).toBeLessThanOrEqual(4)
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
    await vi.waitFor(() => expect(deps.getPreviewJpeg).toHaveBeenCalledTimes(8))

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

  it('evicts only the oldest memo entry at MEMO_LIMIT instead of clearing the whole map', async () => {
    const hasPreviewByIdentity = vi.fn(async () => true)
    const { deps } = makeDeps({ hasPreviewByIdentity })
    const warmer = createPreviewWarmer(deps)

    const items = Array.from({ length: 5001 }, (_, i) => item(`/memo/${i}.jpg`))
    warmer.warm(items)
    await vi.waitFor(() => expect(hasPreviewByIdentity).toHaveBeenCalledTimes(5001))

    hasPreviewByIdentity.mockClear()
    warmer.warm([item('/memo/1.jpg'), item('/memo/0.jpg')])
    await vi.waitFor(() => expect(hasPreviewByIdentity).toHaveBeenCalledTimes(1))

    // Item 0 was evicted; item 1 stayed memoised.
    expect(hasPreviewByIdentity).toHaveBeenCalledWith('/memo/0.jpg', 1000, 2048)
  })

  it('a completed generation updates the memo — re-walks do not re-submit it', async () => {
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
