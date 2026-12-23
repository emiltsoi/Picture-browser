// Wheel-gesture accumulator for image navigation.
//
// Why this exists: discrete-wheel mice emit one big deltaY per notch, but
// trackpads and smooth-scroll mice emit dozens of small deltas per flick.
// Navigating on every event means a single trackpad flick can skip ten
// images. Instead, deltas accumulate into a gesture: one navigation per
// threshold crossed, rate-limited by a short lockout, reset by quiet
// periods and direction reversals. Fast deliberate scrolling still works —
// the lockout caps pace at 1/lockout rather than blocking repetition.
export interface WheelAccumulatorOptions {
  // Accumulated delta needed for one navigation. 100 ~ one classic notch.
  threshold?: number
  // Minimum time between navigations — caps a sustained flick's skip rate.
  lockoutMs?: number
  // Silence after which accumulation resets: a new gesture has begun.
  quietMs?: number
}

export function createWheelAccumulator({
  threshold = 100,
  lockoutMs = 200,
  quietMs = 150,
}: WheelAccumulatorOptions = {}) {
  let accumulated = 0
  let lastNavigationAt = Number.NEGATIVE_INFINITY
  let lastEventAt = Number.NEGATIVE_INFINITY

  // Returns +1 (forward) or -1 (backward) when this event should trigger a
  // navigation, 0 otherwise.
  function push(deltaY: number, now: number): number {
    if (now - lastEventAt > quietMs) {
      accumulated = 0
    }
    lastEventAt = now

    // Direction reversal mid-gesture: the user changed their mind — start
    // over rather than algebraically cancelling their corrective scroll.
    if (accumulated !== 0 && Math.sign(deltaY) !== Math.sign(accumulated)) {
      accumulated = 0
    }
    accumulated += deltaY

    if (Math.abs(accumulated) < threshold) {
      return 0
    }
    if (now - lastNavigationAt < lockoutMs) {
      return 0
    }

    lastNavigationAt = now
    const direction = accumulated > 0 ? 1 : -1
    accumulated = 0
    return direction
  }

  return { push }
}
