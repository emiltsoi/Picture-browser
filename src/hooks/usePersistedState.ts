import { useEffect, useState } from 'react'

// useState mirrored to localStorage: users expect view preferences (sort
// order, thumbnail size, fit mode) to survive restarts, and Electron's
// localStorage already persists per-user in the app data folder. Values are
// JSON-encoded; anything unparseable falls back to the default rather than
// breaking the app over a corrupt preference.
export function usePersistedState<T>(
  key: string,
  defaultValue: T,
  deserialize?: (raw: unknown) => T,
): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(key)
      if (stored === null) {
        return defaultValue
      }
      const parsed: unknown = JSON.parse(stored)
      return deserialize ? deserialize(parsed) : (parsed as T)
    } catch {
      return defaultValue
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // Quota or serialization failure — preferences are best-effort.
    }
  }, [key, value])

  return [value, setValue]
}
