import { describe, it, expect } from 'vitest'
import { createScheduler, TIER_BACKGROUND, TIER_INTERACTIVE, TIER_VISIBLE } from '../../electron/scheduler.js'

describe('decode scheduler', () => {
  it('runs tasks and resolves results', async () => {
    const schedule = createScheduler(2)
    await expect(schedule(TIER_INTERACTIVE, async () => 42)).resolves.toBe(42)
  })

  it('never exceeds the concurrency limit', async () => {
    const schedule = createScheduler(2)
    let inflight = 0
    let peak = 0

    const tasks = Array.from({ length: 10 }, () =>
      schedule(TIER_VISIBLE, async () => {
        inflight++
        peak = Math.max(peak, inflight)
        await new Promise((resolve) => setTimeout(resolve, 5))
        inflight--
      }),
    )
    await Promise.all(tasks)

    expect(peak).toBeLessThanOrEqual(2)
  })

  it('starts interactive work immediately even when every lane is busy', async () => {
    const schedule = createScheduler(1)
    const order: string[] = []

    // Occupy the single lane with a slow visible task.
    const blocker = schedule(TIER_VISIBLE, async () => {
      await new Promise((resolve) => setTimeout(resolve, 30))
      order.push('blocker')
    })
    // Interactive work must not wait for the lane: it is the pixels the user
    // is staring at, and in-flight work cannot be preempted.
    const interactive = schedule(TIER_INTERACTIVE, async () => {
      order.push('interactive')
    })

    await Promise.all([blocker, interactive])

    expect(order[0]).toBe('interactive')
  })

  it('runs queued interactive work before already-queued visible work', async () => {
    const schedule = createScheduler(1)
    const order: string[] = []

    const blocker = schedule(TIER_VISIBLE, async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
      order.push('blocker')
    })
    // Both queue behind the blocker; the interactive one must jump ahead.
    const visible = schedule(TIER_VISIBLE, async () => {
      order.push('visible')
    })
    const interactive = schedule(TIER_INTERACTIVE, async () => {
      await new Promise((resolve) => setTimeout(resolve, 5))
      order.push('interactive')
    })

    await Promise.all([blocker, visible, interactive])

    expect(order.indexOf('interactive')).toBeLessThan(order.indexOf('visible'))
  })

  it('is FIFO within the same tier', async () => {
    const schedule = createScheduler(1)
    const order: number[] = []

    const first = schedule(TIER_VISIBLE, async () => {
      await new Promise((resolve) => setTimeout(resolve, 15))
      order.push(0)
    })
    const second = schedule(TIER_VISIBLE, async () => {
      order.push(1)
    })
    const third = schedule(TIER_VISIBLE, async () => {
      order.push(2)
    })

    await Promise.all([first, second, third])

    expect(order).toEqual([0, 1, 2])
  })

  it('propagates task failures without stalling the queue', async () => {
    const schedule = createScheduler(1)

    await expect(
      schedule(TIER_INTERACTIVE, async () => {
        throw new Error('decode exploded')
      }),
    ).rejects.toThrow('decode exploded')

    // The lane must still be usable afterwards.
    await expect(schedule(TIER_INTERACTIVE, async () => 'fine')).resolves.toBe('fine')
  })

  it('a synchronously-throwing task rejects its promise and releases the lane', async () => {
    const schedule = createScheduler(1)

    // Throwing synchronously (not returning a rejected promise) used to leak
    // the lane: enough of these and every non-interactive tier starved.
    await expect(
      schedule(TIER_VISIBLE, () => {
        throw new Error('sync explosion')
      }),
    ).rejects.toThrow('sync explosion')

    await expect(schedule(TIER_VISIBLE, async () => 'lane survived')).resolves.toBe('lane survived')
  })

  it('saturation with sync-throwing tasks cannot starve the lanes', async () => {
    const schedule = createScheduler(2)

    // Fill and drain the lanes several times over with sync throwers.
    for (let i = 0; i < 8; i++) {
      await expect(
        schedule(TIER_VISIBLE, () => {
          throw new Error('boom')
        }),
      ).rejects.toThrow('boom')
    }

    await expect(schedule(TIER_VISIBLE, async () => 'still scheduling')).resolves.toBe('still scheduling')
  })

  it('runs visible work before background work and routes unknown tiers > 1 to background', async () => {
    const schedule = createScheduler(1)
    const order: string[] = []

    const blocker = schedule(TIER_BACKGROUND, async () => {
      await new Promise((resolve) => setTimeout(resolve, 15))
      order.push('blocker')
    })
    const bg = schedule(TIER_BACKGROUND, async () => {
      order.push('bg')
    })
    const unknown = schedule(99, async () => {
      order.push('unknown')
    })
    const visible = schedule(TIER_VISIBLE, async () => {
      order.push('visible')
    })

    await Promise.all([blocker, bg, unknown, visible])

    expect(order).toEqual(['blocker', 'visible', 'bg', 'unknown'])
  })

  it('preserves FIFO order across queue compaction (>64 dequeues)', async () => {
    const schedule = createScheduler(1)
    const order: number[] = []
    let releaseBlocker = () => {}
    const blocker = schedule(TIER_VISIBLE, () => new Promise<void>((resolve) => {
      releaseBlocker = resolve
    }))

    const tasks = Array.from({ length: 150 }, (_, i) =>
      schedule(TIER_VISIBLE, async () => {
        order.push(i)
      }),
    )
    releaseBlocker()
    await Promise.all([blocker, ...tasks])

    expect(order).toEqual(Array.from({ length: 150 }, (_, i) => i))
  })
})
