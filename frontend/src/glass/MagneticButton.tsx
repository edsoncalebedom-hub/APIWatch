import type { ComponentProps, ReactNode } from 'react'
import { Link } from 'react-router'
import { cn } from '@/lib/cn'
import { useGlassBody } from './useGlassBody'

type Variant = 'primary' | 'secondary' | 'white' | 'danger'
type Size = 'sm' | 'md' | 'lg'

const base =
  'inline-flex w-full items-center justify-center gap-2 whitespace-nowrap font-medium ' +
  'transition-[box-shadow,background-color,opacity] duration-200 active:brightness-95 ' +
  'disabled:opacity-55 select-none'

const variants: Record<Variant, string> = {
  primary:
    'border border-navy-2 bg-linear-to-b from-[#1c457a] to-navy-2 text-white ' +
    'shadow-[inset_0_1px_0_rgb(255_255_255/0.2),0_8px_18px_-8px_rgb(7_27_58/0.55)]',
  secondary:
    'border border-[#cbd8e7] bg-white/75 text-navy shadow-[0_1px_2px_rgb(7_27_58/0.05)] ' +
    '[--btn-light:0.7] [--btn-light-color:var(--color-sky)]',
  white:
    'bg-white text-navy shadow-[0_8px_20px_-8px_rgb(0_0_0/0.45)] ' +
    '[--btn-light:0.9] [--btn-light-color:var(--color-sky)]',
  danger: 'border border-bad bg-bad text-white',
}

const sizes: Record<Size, string> = {
  sm: 'min-h-10 rounded-lg px-3.5 text-sm',
  md: 'min-h-11 rounded-xl px-5 text-[0.9375rem]',
  lg: 'min-h-12 rounded-xl px-5 text-[1.0625rem]',
}

interface CommonProps {
  variant?: Variant
  size?: Size
  /** Classes for the outer wrapper. */
  className?: string
  children: ReactNode
}

type AsLink = CommonProps & { to: string } & Omit<ComponentProps<typeof Link>, keyof CommonProps | 'to' | 'ref'>
type AsButton = CommonProps & { to?: undefined } & Omit<ComponentProps<'button'>, keyof CommonProps | 'ref'>

/** A button (or router link, when `to` is given) that leans gently towards the pointer. */
export function MagneticButton(props: AsLink | AsButton) {
  const { zone, surface } = useGlassBody<HTMLSpanElement>('magnetic', 4)
  const setSurface = (el: HTMLElement | null) => {
    surface.current = el
  }
  const { variant = 'primary', size = 'md', className, children, ...rest } = props
  const classes = cn(base, variants[variant], sizes[size])

  return (
    <span ref={zone} className={cn('magnetic', className)}>
      {rest.to !== undefined ? (
        <Link {...rest} ref={setSurface} className={classes}>
          {children}
        </Link>
      ) : (
        <button type="button" {...rest} ref={setSurface} className={classes}>
          {children}
        </button>
      )}
    </span>
  )
}
