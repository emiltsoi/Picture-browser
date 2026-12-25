export type {
  SortField,
  SortDirection,
  DirectoryLoadResult,
  ImageItem,
  TagIndex,
  TagImageEntry,
  ExifMetadata,
} from '../electron/types'

export type FitMode = 'actual' | 'fit-width' | 'fit-height' | 'fit-screen' | 'custom'
export type SlideshowOrder = 'forward' | 'reverse' | 'shuffle'
export type SlideshowTransition = 'none' | 'crossfade' | 'slide'

export type SlideshowConfig = {
  intervalMs: number
  order: SlideshowOrder
  loop: boolean
  stopAtEnd: boolean
  transition: SlideshowTransition
  transitionMs: number
}
