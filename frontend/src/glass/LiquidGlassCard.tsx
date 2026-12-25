import type { ReactNode, RefCallback } from 'react'
import { cn } from '@/lib/cn'
import { useGlassBody } from './useGlassBody'

interface LiquidGlassCardProps {
  children: ReactNode
  /** Classes for the outer hit zone: size, position and `rounded-*`. */
  className?: string
  /** Classes for the inner content box: padding and layout. */
  contentClassName?: string
  tone?: 'clear' | 'navy'
  /** Maximum tilt in degrees. */
  tilt?: number
  as?: 'div' | 'article' | 'section' | 'li'
  'aria-label'?: string
  'aria-labelledby'?: string
}

/**
 * A translucent pane that tilts, lifts and catches light under the pointer.
 * The outer element stays still so the hit area never moves out from under it.
 */
export function LiquidGlassCard({
  children,
  className,
  contentClassName,
  tone = 'clear',
  tilt,
  as: Tag = 'div',
  ...aria
}: LiquidGlassCardProps) {
  const { zone, surface } = useGlassBody<HTMLElement>('glass', tilt)
  return (
    <Tag
      ref={zone as unknown as RefCallback<HTMLElement>}
      className={cn('lg', tone === 'navy' && 'lg-navy', className)}
      {...aria}
    >
      <div
        ref={(el) => {
          surface.current = el
        }}
        className="lg-surface"
      >
        <span className="lg-light" aria-hidden="true">
          <span className="lg-ripple" />
        </span>
        <span className="lg-edge" aria-hidden="true" />
        <div className={cn('lg-content relative h-full', contentClassName)}>{children}</div>
      </div>
    </Tag>
  )
}
