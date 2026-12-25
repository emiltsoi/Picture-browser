export type ThemeId = 'obsidian' | 'darkroom' | 'midgray'

export const DEFAULT_THEME: ThemeId = 'obsidian'

export interface ThemeConfig {
  id: ThemeId
  label: string
  description: string
  titleBarColor: string
  titleBarSymbolColor: string
  swatch: string
}

export const THEMES: readonly ThemeConfig[] = [
  {
    id: 'obsidian',
    label: 'Obsidian',
    description: 'Cool studio dark',
    titleBarColor: '#111317',
    titleBarSymbolColor: '#cbd5e1',
    swatch: '#5b8def',
  },
  {
    id: 'darkroom',
    label: 'Darkroom',
    description: 'Neutral carbon & amber',
    titleBarColor: '#141416',
    titleBarSymbolColor: '#d4d4d8',
    swatch: '#e5a04d',
  },
  {
    id: 'midgray',
    label: 'Mid-Gray',
    description: 'Exposure-neutral studio gray',
    titleBarColor: '#222428',
    titleBarSymbolColor: '#e2e8f0',
    swatch: '#60a5fa',
  },
] as const

export function normalizeThemeId(raw: unknown): ThemeId {
  if (raw === 'obsidian' || raw === 'darkroom' || raw === 'midgray') {
    return raw
  }
  return DEFAULT_THEME
}

export function getThemeConfig(id: ThemeId): ThemeConfig {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0]
}

export function getNextThemeId(id: ThemeId): ThemeId {
  const index = THEMES.findIndex((theme) => theme.id === id)
  if (index === -1) {
    return DEFAULT_THEME
  }
  return THEMES[(index + 1) % THEMES.length].id
}

export function applyTheme(id: ThemeId): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = id
  }
}
