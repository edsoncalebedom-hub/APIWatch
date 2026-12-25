import { cn } from '@/lib/cn'

const outer = [
  [16, 4],
  [26.4, 10],
  [26.4, 22],
  [16, 28],
  [5.6, 22],
  [5.6, 10],
] as const
const inner = [
  [16, 10.5],
  [20.8, 13.2],
  [20.8, 18.8],
  [16, 21.5],
  [11.2, 18.8],
  [11.2, 13.2],
] as const
const ring = (points: ReadonlyArray<readonly [number, number]>) => `M${points.map((p) => p.join(' ')).join('L')}Z`

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('text-steel', className)} aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round">
        <path d={ring(outer)} />
        <path d={ring(inner)} />
        <path d={outer.map((p, i) => `M${p.join(' ')}L${inner[i]!.join(' ')}`).join('')} />
        <path d="M11.2 13.2L16 16l4.8-2.8M16 16v5.5" />
      </g>
      {outer.map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="2.3" fill="#fff" stroke="currentColor" strokeWidth="1.5" />
      ))}
      <circle cx="16" cy="16" r="1.7" fill="currentColor" />
    </svg>
  )
}

export function Logo({ size = 'md', className }: { size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const mark = { sm: 'size-7', md: 'size-9', lg: 'size-14' }[size]
  const text = { sm: 'text-base', md: 'text-[1.375rem]', lg: 'text-4xl' }[size]
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark className={mark} />
      <span className={cn('font-semibold tracking-[-0.025em] text-navy', text)}>APIWatch</span>
    </span>
  )
}
