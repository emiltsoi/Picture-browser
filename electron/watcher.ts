import fs from 'node:fs'

// Watches the loaded directory for changes and invokes a debounced callback.
//
// Design notes:
// - One watcher at a time: the app has exactly one loaded folder. watch()
//   replaces any previous watcher; same-path calls are no-ops so refreshes
//   don't churn the OS handle.
// - Events are debounced with a trailing edge: batch operations (extracting
//   an archive, copying a shoot) fire hundreds of events, and each reload
//   they trigger costs a scan plus metadata traffic — real money on network
//   drives.
// - fs.watch is best-effort by nature: SMB shares can drop events under
//   load, and some filesystems don't support watching at all. Errors are
//   swallowed deliberately — watching is an enhancement, manual Refresh is
//   the fallback, and a crashing watcher must never take the app down.
// - The watched directory's own scan output never triggers the watcher:
//   the app writes nothing into watched folders (caches live in userData),
//   so there is no feedback loop to guard against.
// - Watching is top-level only (fs.watch without `recursive`): the app's
//   folder model is flat, so subdirectory changes are deliberately ignored
//   rather than watched and discarded.
const DEBOUNCE_MS = 500

export interface DirectoryWatcher {
  watch: (directoryPath: string) => void
  unwatch: () => void
  watchedPath: () => string | null
}

export function createDirectoryWatcher(onChanged: () => void, debounceMs = DEBOUNCE_MS): DirectoryWatcher {
  let watcher: fs.FSWatcher | null = null
  let currentPath: string | null = null
  let debounceTimer: NodeJS.Timeout | null = null

  function clearDebounce() {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer)
      debounceTimer = null
    }
  }

  function unwatch() {
    clearDebounce()
    if (watcher) {
      watcher.close()
      watcher = null
    }
    currentPath = null
  }

  function watch(directoryPath: string) {
    if (currentPath === directoryPath && watcher) {
      return
    }
    unwatch()
    currentPath = directoryPath
    try {
      watcher = fs.watch(directoryPath, () => {
        clearDebounce()
        debounceTimer = setTimeout(() => {
          debounceTimer = null
          onChanged()
        }, debounceMs)
        // A pending debounce must never hold the event loop open on quit.
        debounceTimer.unref?.()
      })
      watcher.on('error', () => {
        // Network drops, unmounts, permission changes. The watcher is dead
        // either way — clean up so a later successful load can re-arm.
        unwatch()
      })
    } catch {
      // Filesystem doesn't support watching (some network drives, exotic
      // mounts). Manual refresh remains.
      watcher = null
      currentPath = null
    }
  }

  return {
    watch,
    unwatch,
    watchedPath: () => currentPath,
  }
}
