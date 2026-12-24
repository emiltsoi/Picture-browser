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
  tier: number
  sequence: number
  run: () => Promise<T>
  resolve: (value: T) => void
  reject: (error: unknown) => void
}

export const TIER_INTERACTIVE = 0
export const TIER_VISIBLE = 1
export const TIER_BACKGROUND = 2

const DEFAULT_CONCURRENCY = 6

export function createScheduler(concurrency = DEFAULT_CONCURRENCY) {
  const queue: Array<Task<unknown>> = []
  let inflight = 0
  let sequence = 0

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
    // Interactive tasks start immediately regardless of lane occupancy: they
    // are the pixels the user is staring at, and the scheduler cannot preempt
    // in-flight work — so interactive work must never wait for a lane at all.
    // Transient CPU oversubscription is the acceptable cost.
    for (let index = queue.findIndex((task) => task.tier === TIER_INTERACTIVE); index !== -1; index = queue.findIndex((task) => task.tier === TIER_INTERACTIVE)) {
      const [task] = queue.splice(index, 1)
      start(task)
    }

    while (inflight < concurrency && queue.length > 0) {
      // Highest priority first; FIFO within a tier.
      queue.sort((a, b) => a.tier - b.tier || a.sequence - b.sequence)
      const task = queue.shift()
      if (!task) {
        return
      }
      start(task)
    }
  }

  return function schedule<T>(tier: number, run: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      queue.push({ tier, sequence: sequence++, run, resolve, reject } as Task<unknown>)
      pump()
    })
  }
}
