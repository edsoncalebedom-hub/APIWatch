import { CircleCheck, CircleDashed, CircleX, PauseCircle, TriangleAlert, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { LiquidGlassCard } from '@/glass/LiquidGlassCard'
import { cn } from '@/lib/cn'
import { formatAgo, formatDateTime, formatLatency } from '@/lib/format'
import type { MonitorStatus, Range, RecentCheck } from '@/lib/types'

const statuses: Record<MonitorStatus, { label: string; icon: LucideIcon; className: string }> = {
  up: { label: 'Up', icon: CircleCheck, className: 'bg-ok-soft text-ok' },
  degraded: { label: 'Slow', icon: TriangleAlert, className: 'bg-warn-soft text-warn' },
  down: { label: 'Down', icon: CircleX, className: 'bg-bad-soft text-bad' },
  paused: { label: 'Paused', icon: PauseCircle, className: 'bg-[#e8eef6] text-muted' },
  pending: { label: 'First check pending', icon: CircleDashed, className: 'bg-sky text-navy-2' },
}

export function StatusBadge({ status }: { status: MonitorStatus }) {
  const { label, icon: Icon, className } = statuses[status]
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.8125rem] font-medium whitespace-nowrap', className)}>
      <Icon className="size-3.5" strokeWidth={2.2} aria-hidden="true" />
      {label}
    </span>
  )
}

/** Static surface for dense content, where movement would get in the way of reading. */
export function Panel({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('min-w-0 rounded-2xl border border-[#d8e3ef] bg-white/80 shadow-soft', className)}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
          <h2 className="text-base font-semibold tracking-[-0.01em] text-navy">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function StatTile({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <LiquidGlassCard tilt={5} className="[--lg-radius:1rem]" contentClassName="px-5 py-4.5">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-[1.75rem] leading-tight font-semibold tracking-[-0.03em] text-navy">{value}</p>
      <p className="mt-1 min-h-5 text-[0.8125rem] text-muted">{note}</p>
    </LiquidGlassCard>
  )
}

const ranges: Array<{ value: Range; label: string }> = [
  { value: '24h', label: '24 hours' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
]

export function RangePicker({ value, onChange }: { value: Range; onChange: (range: Range) => void }) {
  return (
    <div role="group" aria-label="Time range" className="inline-flex rounded-xl border border-[#d8e3ef] bg-white/70 p-1">
      {ranges.map((range) => (
        <button
          key={range.value}
          type="button"
          aria-pressed={value === range.value}
          onClick={() => onChange(range.value)}
          className={cn(
            'min-h-9 rounded-lg px-3 text-sm transition-colors',
            value === range.value ? 'bg-navy-2 font-medium text-white' : 'text-muted hover:text-navy',
          )}
        >
          {range.label}
        </button>
      ))}
    </div>
  )
}

/** The latest checks as a strip: height is response time, red is a failure. */
export function CheckStrip({ checks, slots = 30 }: { checks: RecentCheck[]; slots?: number }) {
  const max = Math.max(1, ...checks.map((c) => c.latency_ms ?? 0))
  const failures = checks.filter((c) => !c.ok).length
  const label = checks.length
    ? `Last ${checks.length} checks: ${failures === 0 ? 'all passed' : `${failures} failed`}`
    : 'No checks yet'
  return (
    <div role="img" aria-label={label} className="flex h-8 items-end gap-[2px]">
      {Array.from({ length: Math.max(0, slots - checks.length) }, (_, i) => (
        <span key={`empty-${i}`} className="h-1 min-w-0 flex-1 rounded-full bg-line" />
      ))}
      {checks.map((check) => (
        <span
          key={check.checked_at}
          title={`${formatDateTime(check.checked_at)}: ${check.ok ? formatLatency(check.latency_ms) : 'failed'}`}
          className={cn('min-w-0 flex-1 rounded-t-[2px]', check.ok ? 'bg-[#6f98c6]' : 'bg-bad')}
          style={{ height: check.ok ? `${22 + 78 * ((check.latency_ms ?? 0) / max)}%` : '100%' }}
        />
      ))}
    </div>
  )
}

/** Relative time that keeps itself current. */
export function Ago({ at }: { at: string | null }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5_000)
    return () => clearInterval(timer)
  }, [])
  if (!at) return <>never</>
  return (
    <time dateTime={at} title={formatDateTime(at)}>
      {formatAgo(at, Math.max(now, Date.parse(at)))}
    </time>
  )
}

export function PageHeader({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
      <h1 className="min-w-0 text-[1.75rem] leading-tight font-semibold tracking-[-0.03em] break-words text-navy">{title}</h1>
      {children}
    </div>
  )
}
