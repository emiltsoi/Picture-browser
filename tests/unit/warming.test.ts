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
    // Gate the first generation so the walk is parked mid-item when the
    // superseding call arrives.
    let release = (): void => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const { deps, generated } = makeDeps({
      getPreviewJpeg: vi.fn(async (filePath: string) => {
        generated.push(filePath)
        await gate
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
    // item: first-2 is never generated.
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

  it('serializes generation — never overlaps items', async () => {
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
    createPreviewWarmer(deps).warm([item('/a.jpg'), item('/b.jpg'), item('/c.jpg')])
    await flush()

    expect(maxConcurrent).toBe(1)
  })
})
