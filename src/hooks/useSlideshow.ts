import { useEffect, useRef } from 'react'
import type { SlideshowConfig } from '../types'

interface UseSlideshowOptions {
  isPlaying: boolean
  config: SlideshowConfig
  imageCount: number
  currentIndex: number
  onNavigate: (nextDisplayIndex: number) => void
  onStop?: () => void
}

export function useSlideshow({ isPlaying, config, imageCount, currentIndex, onNavigate, onStop }: UseSlideshowOptions) {
  const timerRef = useRef<number | null>(null)
  const shuffleSequenceRef = useRef<number[]>([])
  const shuffleIndexRef = useRef(0)
  // Latest-callback refs keep the interval from tearing down when the caller
  // passes fresh inline functions on every render.
  const onNavigateRef = useRef(onNavigate)
  const onStopRef = useRef(onStop)

  useEffect(() => {
    onNavigateRef.current = onNavigate
    onStopRef.current = onStop
  })

  const stopTimer = () => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
  }

  useEffect(() => {
    if (!isPlaying || imageCount === 0) {
      stopTimer()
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

    const atEnd =
      (config.order === 'forward' && currentIndex >= imageCount - 1) ||
      (config.order === 'reverse' && currentIndex <= 0)

    // At the end: stop when "Stop at End" is checked, or when there is no loop;
    // otherwise wrap around on the next tick.
    if (atEnd && (config.stopAtEnd || !config.loop)) {
      stopTimer()
      onStopRef.current?.()
      return
    }

    timerRef.current = window.setInterval(() => {
      if (config.order === 'shuffle') {
        shuffleIndexRef.current = (shuffleIndexRef.current + 1) % shuffleSequenceRef.current.length
        onNavigateRef.current(shuffleSequenceRef.current[shuffleIndexRef.current])
      } else if (config.order === 'forward') {
        onNavigateRef.current(currentIndex >= imageCount - 1 ? 0 : currentIndex + 1)
      } else if (config.order === 'reverse') {
        onNavigateRef.current(currentIndex <= 0 ? imageCount - 1 : currentIndex - 1)
      }
    }, config.intervalMs)

    return () => stopTimer()
  }, [isPlaying, config, imageCount, currentIndex])
}
