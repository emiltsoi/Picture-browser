import { afterEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_THEME,
  THEMES,
  applyTheme,
  getNextThemeId,
  getThemeConfig,
  normalizeThemeId,
  type ThemeId,
} from '../../src/utils/theme'

describe('theme utilities', () => {
  afterEach(() => {
    delete document.documentElement.dataset.theme
  })

  describe('normalizeThemeId', () => {
    it('returns valid theme ids unchanged', () => {
      expect(normalizeThemeId('obsidian')).toBe('obsidian')
      expect(normalizeThemeId('darkroom')).toBe('darkroom')
      expect(normalizeThemeId('midgray')).toBe('midgray')
    })

    it('falls back to DEFAULT_THEME for invalid strings', () => {
      expect(normalizeThemeId('')).toBe(DEFAULT_THEME)
      expect(normalizeThemeId('light')).toBe(DEFAULT_THEME)
      expect(normalizeThemeId('OBSIDIAN')).toBe(DEFAULT_THEME)
      expect(normalizeThemeId('midnight')).toBe(DEFAULT_THEME)
    })

    it('falls back to DEFAULT_THEME for non-string values', () => {
      expect(normalizeThemeId(null)).toBe(DEFAULT_THEME)
      expect(normalizeThemeId(undefined)).toBe(DEFAULT_THEME)
      expect(normalizeThemeId(42)).toBe(DEFAULT_THEME)
      expect(normalizeThemeId(true)).toBe(DEFAULT_THEME)
      expect(normalizeThemeId({})).toBe(DEFAULT_THEME)
      expect(normalizeThemeId(['darkroom'])).toBe(DEFAULT_THEME)
    })
  })

  describe('getThemeConfig', () => {
    it('returns matching metadata for every theme id', () => {
      expect(THEMES).toHaveLength(3)
      expect(getThemeConfig('obsidian')).toEqual({
        id: 'obsidian',
        label: 'Obsidian',
        description: 'Cool studio dark',
        titleBarColor: '#111317',
        titleBarSymbolColor: '#cbd5e1',
        swatch: '#5b8def',
      })
      expect(getThemeConfig('darkroom')).toEqual({
        id: 'darkroom',
        label: 'Darkroom',
        description: 'Neutral carbon & amber',
        titleBarColor: '#141416',
        titleBarSymbolColor: '#d4d4d8',
        swatch: '#e5a04d',
      })
      expect(getThemeConfig('midgray')).toEqual({
        id: 'midgray',
        label: 'Mid-Gray',
        description: 'Exposure-neutral studio gray',
        titleBarColor: '#222428',
        titleBarSymbolColor: '#e2e8f0',
        swatch: '#60a5fa',
      })
    })
  })

  describe('getNextThemeId', () => {
    it('cycles through all three themes in order and wraps around', () => {
      expect(getNextThemeId('obsidian')).toBe('darkroom')
      expect(getNextThemeId('darkroom')).toBe('midgray')
      expect(getNextThemeId('midgray')).toBe('obsidian')
    })

    it('falls back to DEFAULT_THEME for an unexpected id', () => {
      expect(getNextThemeId('unknown' as ThemeId)).toBe(DEFAULT_THEME)
    })
  })

  describe('applyTheme', () => {
    it('sets document.documentElement.dataset.theme', () => {
      applyTheme('darkroom')
      expect(document.documentElement.dataset.theme).toBe('darkroom')

      applyTheme('midgray')
      expect(document.documentElement.dataset.theme).toBe('midgray')

      applyTheme('obsidian')
      expect(document.documentElement.dataset.theme).toBe('obsidian')
    })
  })
})
