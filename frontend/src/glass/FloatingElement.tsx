import type { CSSProperties, ReactNode } from 'react'
import { cn } from '@/lib/cn'

interface FloatingElementProps {
  children: ReactNode
  className?: string
  /** Travel in pixels. */
  distance?: number
  /** Seconds for one half cycle. */
  duration?: number
  delay?: number
  /** Degrees of roll at each extreme. */
  rotate?: number
}

/** Slow idle drift. Pure CSS, and paused by an ancestor with `data-offscreen`. */
export function FloatingElement({
  children,
  className,
  distance = 6,
  duration = 6,
  delay = 0,
  rotate = 0,
}: FloatingElementProps) {
  const style = {
    '--float-distance': `${distance}px`,
    '--float-duration': `${duration}s`,
    '--float-delay': `${delay}s`,
    '--float-rotate': `${rotate}deg`,
  } as CSSProperties
  return (
    <div className={cn('floating h-full w-full', className)} style={style}>
      {children}
    </div>
  )
}
