import { describe, it, expect } from 'vitest'
import { createWheelAccumulator } from '../../src/utils/wheel'

describe('wheel accumulator', () => {
  it('a single discrete notch navigates once', () => {
    const acc = createWheelAccumulator()
    expect(acc.push(120, 1000)).toBe(1)
  })

  it('small trackpad deltas accumulate into one navigation', () => {
    const acc = createWheelAccumulator()
    expect(acc.push(15, 1000)).toBe(0)
    expect(acc.push(20, 1016)).toBe(0)
    expect(acc.push(25, 1032)).toBe(0)
    expect(acc.push(20, 1048)).toBe(0)
    expect(acc.push(25, 1064)).toBe(1) // crossed 100 total
  })

  it('one big flick does not bank multiple navigations', () => {
    const acc = createWheelAccumulator()
    // Momentum burst totalling ~600px — navigates once, remainder discarded.
    let navigations = 0
    for (let i = 0; i < 10; i++) {
      navigations += acc.push(60, 1000 + i * 10) !== 0 ? 1 : 0
    }
    expect(navigations).toBe(1)
  })

  it('upward scrolls navigate backward', () => {
    const acc = createWheelAccumulator()
    expect(acc.push(-120, 1000)).toBe(-1)
  })

  it('lockout rate-limits a sustained scroll but does not block it', () => {
    const acc = createWheelAccumulator()
    expect(acc.push(120, 1000)).toBe(1)
    // Immediately after: within lockout — no nav even past threshold.
    expect(acc.push(120, 1050)).toBe(0)
    expect(acc.push(120, 1100)).toBe(0)
    // Lockout expired: sustained scrolling navigates again.
    expect(acc.push(120, 1250)).toBe(1)
  })

  it('quiet periods reset accumulation — half a gesture never leaks', () => {
    const acc = createWheelAccumulator()
    expect(acc.push(40, 1000)).toBe(0)
    expect(acc.push(40, 1100)).toBe(0) // 80 total — still under threshold
    // 200ms silence: gesture forgotten. The next 40 starts from zero…
    expect(acc.push(40, 1301)).toBe(0)
    expect(acc.push(40, 1320)).toBe(0) // 80 again — proving the reset happened
    expect(acc.push(40, 1340)).toBe(1) // and only the third one navigates
  })

  it('direction reversal restarts accumulation', () => {
    const acc = createWheelAccumulator()
    expect(acc.push(80, 1000)).toBe(0)
    // User corrects course: the forward gesture shouldn't complete.
    expect(acc.push(-30, 1050)).toBe(0)
    // The reversal accumulated only -30 — nowhere near threshold.
    expect(acc.push(-30, 1100)).toBe(0)
    expect(acc.push(-60, 1150)).toBe(-1)
  })

  it('respects custom threshold/lockout/quiet options', () => {
    const acc = createWheelAccumulator({ threshold: 50, lockoutMs: 100, quietMs: 100 })
    expect(acc.push(50, 1000)).toBe(1)
    expect(acc.push(50, 1050)).toBe(0) // in custom lockout
    expect(acc.push(50, 1101)).toBe(1)
  })
})
