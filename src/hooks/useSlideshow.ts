import { useEffect, useRef, useState } from 'react'
import type { SlideshowConfig, SlideshowOrder } from '../types'

interface UseSlideshowOptions {
  isPlaying: boolean
  config: SlideshowConfig
  imageCount: number
  currentIndex: number
  onNext: () => void
  onPrevious: () => void
  onShuffleIndex?: (index: number) => void
}

export function useSlideshow({
  isPlaying,
  config,
  imageCount,
  currentIndex,
  onNext,
  onPrevious,
  onShuffleIndex,
  onStop,
}: UseSlideshowOptions & { onStop?: () => void }) {
  const timerRef = useRef<number | null>(null)
  const shuffleSequenceRef = useRef<number[]>([])
  const shuffleIndexRef = useRef(0)

  useEffect(() => {
    if (!isPlaying || imageCount === 0) {
      if (timerRef.current !== null) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
      return
    }

    if (config.order === 'shuffle') {
      if (shuffleSequenceRef.current.length === 0 || shuffleSequenceRef.current.length !== imageCount) {
        const sequence = Array.from({ length: imageCount }, (_, i) => i)
        for (let i = sequence.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1))
          ;[sequence[i], sequence[j]] = [sequence[j], sequence[i]]
        }
        shuffleSequenceRef.current = sequence
        shuffleIndexRef.current = 0
      }
    }

    const shouldStopAtEnd =
      config.stopAtEnd &&
      ((config.order === 'forward' && currentIndex >= imageCount - 1) ||
        (config.order === 'reverse' && currentIndex <= 0))

    if (shouldStopAtEnd) {
      if (timerRef.current !== null) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
      onStop?.()
      return
    }

    timerRef.current = window.setInterval(() => {
      if (config.order === 'forward') {
        if (currentIndex >= imageCount - 1 && config.stopAtEnd) {
          if (timerRef.current !== null) {
            clearInterval(timerRef.current)
            timerRef.current = null
          }
          onStop?.()
        } else if (currentIndex >= imageCount - 1 && config.loop) {
          onNext()
        } else {
          onNext()
        }
      } else if (config.order === 'reverse') {
        if (currentIndex <= 0 && config.stopAtEnd) {
          if (timerRef.current !== null) {
            clearInterval(timerRef.current)
            timerRef.current = null
          }
          onStop?.()
        } else if (currentIndex <= 0 && config.loop) {
          onPrevious()
        } else {
          onPrevious()
        }
      } else if (config.order === 'shuffle') {
        shuffleIndexRef.current = (shuffleIndexRef.current + 1) % shuffleSequenceRef.current.length
        const nextIndex = shuffleSequenceRef.current[shuffleIndexRef.current]
        if (onShuffleIndex) {
          onShuffleIndex(nextIndex)
        }
      }
    }, config.intervalMs)

    return () => {
      if (timerRef.current !== null) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
    }
  }, [isPlaying, config, imageCount, currentIndex, onNext, onPrevious, onShuffleIndex, onStop])

  return { isPlaying }
}
