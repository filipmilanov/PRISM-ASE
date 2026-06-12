import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import styles from './CardCarousel.module.css'

interface CardCarouselProps {
  children: ReactNode
  prevLabel?: string
  nextLabel?: string
}

export function CardCarousel({
  children,
  prevLabel = 'Previous',
  nextLabel = 'Next',
}: CardCarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [atStart, setAtStart] = useState(true)
  const [atEnd, setAtEnd] = useState(false)

  const update = useCallback(() => {
    const el = trackRef.current
    if (!el) return
    const maxScroll = el.scrollWidth - el.clientWidth
    // Tolerate sub-pixel/snap rounding so the ends register reliably.
    setAtStart(el.scrollLeft <= 2)
    setAtEnd(maxScroll <= 0 || el.scrollLeft >= maxScroll - 2)
  }, [])

  useEffect(() => {
    update()
    const el = trackRef.current
    if (!el) return
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [update, children])

  const cardStep = (el: HTMLDivElement): number => {
    const first = el.firstElementChild as HTMLElement | null
    if (!first) return el.clientWidth
    const gap = parseFloat(getComputedStyle(el).columnGap || '0') || 0
    return first.offsetWidth + gap
  }

  const page = (direction: 1 | -1) => {
    const el = trackRef.current
    if (!el) return
    const step = cardStep(el)
    const perView = Math.max(1, Math.round(el.clientWidth / step))
    const maxScroll = el.scrollWidth - el.clientWidth
    const target = Math.max(0, Math.min(maxScroll, el.scrollLeft + direction * perView * step))
    const snapped = direction < 0 ? Math.round(target / step) * step : target
    el.scrollTo({ left: Math.max(0, snapped), behavior: 'smooth' })
  }

  return (
    <div className={styles.root}>
      <button
        type="button"
        className={styles.navButton}
        disabled={atStart}
        onClick={() => page(-1)}
        aria-label={prevLabel}
      >
        ‹
      </button>
      <div className={styles.track} ref={trackRef} onScroll={update}>
        {children}
      </div>
      <button
        type="button"
        className={styles.navButton}
        disabled={atEnd}
        onClick={() => page(1)}
        aria-label={nextLabel}
      >
        ›
      </button>
    </div>
  )
}
