// Priority-aware scheduler for heavy image-decode work in the main process.
// Everything that decodes pixels (thumbnail generation, preview generation)
// funnels through here so that work the user is actively waiting on always
// wins over background-fill work. Without this, a cold album open floods the
// decode lanes with sidebar thumbnails and the image the user is actually
// looking at waits behind them — priority inversion.
//
// Tiers (lower number = more urgent):
//   0  interactive — the preview/original the viewer needs right now
//   1  visible     — sidebar thumbnails and neighbor prefetching
//   2  background  — idle-time preview warming; yields to everything
type Task<T> = {
  run: () => Promise<T>
  resolve: (value: T) => void
  reject: (error: unknown) => void
}

export const TIER_INTERACTIVE = 0
export const TIER_VISIBLE = 1
export const TIER_BACKGROUND = 2

const DEFAULT_CONCURRENCY = 6

class FifoQueue<T> {
  private items: T[] = []
  private head = 0

  push(item: T): void {
    this.items.push(item)
  }

  shift(): T | undefined {
    if (this.head >= this.items.length) {
      return undefined
    }
    const item = this.items[this.head++]
    if (this.head === this.items.length) {
      this.items.length = 0
      this.head = 0
    } else if (this.head > 64 && this.head * 2 >= this.items.length) {
      this.items = this.items.slice(this.head)
      this.head = 0
    }
    return item
  }
}

export function createScheduler(concurrency = DEFAULT_CONCURRENCY) {
  const visibleQueue = new FifoQueue<Task<unknown>>()
  const backgroundQueue = new FifoQueue<Task<unknown>>()
  let inflight = 0

  function start(task: Task<unknown>) {
    inflight++
    // A synchronously-throwing run() must still settle the task: letting the
    // exception escape here skips the finally, leaks the lane permanently,
    // and after enough of them the non-interactive tiers silently die.
    let result: Promise<unknown>
    try {
      result = task.run()
    } catch (error) {
      result = Promise.reject(error)
    }
    result
      .then(task.resolve, task.reject)
      .finally(() => {
        inflight--
        pump()
      })
  }

  function pump() {
    while (inflight < concurrency) {
      const task = visibleQueue.shift() ?? backgroundQueue.shift()
      if (!task) {
        return
      }
      start(task)
    }
  }

  return function schedule<T>(tier: number, run: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const task = { run, resolve, reject } as Task<unknown>
      // Interactive tasks start immediately regardless of lane occupancy: they
      // are the pixels the user is staring at, and the scheduler cannot preempt
      // in-flight work — so interactive work must never wait for a lane at all.
      if (tier === TIER_INTERACTIVE) {
        start(task)
        return
      }
      if (tier === TIER_VISIBLE) {
        visibleQueue.push(task)
      } else {
        backgroundQueue.push(task)
      }
      pump()
    })
  }
}
