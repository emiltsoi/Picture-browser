import { describe, it, expect } from 'vitest'
import { shouldIgnoreKeyEvent } from '../../src/utils/keyboard'

function el(tagName: string, isContentEditable = false) {
  return { tagName, isContentEditable } as unknown as HTMLElement
}

function eventFor(overrides: Record<string, unknown> = {}) {
  return {
    target: document.body,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    ...overrides,
  }
}

describe('shouldIgnoreKeyEvent', () => {
  it('ignores modified combos — they belong to the system or the control', () => {
    expect(shouldIgnoreKeyEvent(eventFor({ ctrlKey: true }))).toBe(true)
    expect(shouldIgnoreKeyEvent(eventFor({ altKey: true }))).toBe(true)
    expect(shouldIgnoreKeyEvent(eventFor({ metaKey: true }))).toBe(true)
  })

  it('does not ignore shift-only events — ? is shift+/', () => {
    expect(shouldIgnoreKeyEvent(eventFor())).toBe(false)
  })

  it('ignores events inside text-editing controls', () => {
    expect(shouldIgnoreKeyEvent(eventFor({ target: el('INPUT') }))).toBe(true)
    expect(shouldIgnoreKeyEvent(eventFor({ target: el('TEXTAREA') }))).toBe(true)
    expect(shouldIgnoreKeyEvent(eventFor({ target: el('DIV', true) }))).toBe(true)
  })

  it('ignores events on selects — arrows and letters change their value', () => {
    expect(shouldIgnoreKeyEvent(eventFor({ target: el('SELECT') }))).toBe(true)
  })

  it('lets bare keys on the body through', () => {
    expect(shouldIgnoreKeyEvent(eventFor())).toBe(false)
  })

  it('lets bare keys on buttons through — arrows do not activate buttons', () => {
    expect(shouldIgnoreKeyEvent(eventFor({ target: el('BUTTON') }))).toBe(false)
  })
})
