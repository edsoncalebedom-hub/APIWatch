import { Plus } from 'lucide-react'
import { Link } from 'react-router'
import { ErrorState, Spinner } from '@/components/ui'
import { MagneticButton } from '@/glass/MagneticButton'
import { formatLatency, formatUptime } from '@/lib/format'
import type { Monitor } from '@/lib/types'
import { usePageTitle } from '@/lib/usePageTitle'
import { useMonitoring, useMonitors } from './monitoring'
import { FirstMonitor } from './Overview'
import { CheckStrip, PageHeader, Panel, StatusBadge } from './widgets'

export default function Monitors() {
  usePageTitle('Monitors')
  const { api, base } = useMonitoring()
  const { data, isPending, error, refetch } = useMonitors()
  if (isPending) return <Spinner label="Loading monitors" />
  if (!data) return <ErrorState error={error!} onRetry={() => void refetch()} />
  if (data.length === 0) return <FirstMonitor />
  return (
    <>
      <PageHeader title="Monitors">
        {api.mode === 'live' && (
          <MagneticButton to={`${base}/monitors/new`} size="sm">
            <Plus className="size-4.5" aria-hidden="true" /> Add monitor
          </MagneticButton>
        )}
      </PageHeader>
      <Panel>
        <MonitorList monitors={data} />
      </Panel>
    </>
  )
}

export function MonitorList({ monitors }: { monitors: Monitor[] }) {
  const { base } = useMonitoring()
  return (
    <ul className="divide-y divide-line px-2 py-2">
      {monitors.map((monitor) => (
        <li key={monitor.id}>
          <Link
            to={`${base}/monitors/${monitor.id}`}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-3 rounded-xl px-3 py-4 transition-colors hover:bg-sky/40 md:grid-cols-[minmax(0,1.5fr)_minmax(7rem,1fr)_5.5rem_5rem_auto]"
          >
            <span className="min-w-0">
              <span className="block truncate font-medium text-navy">{monitor.name}</span>
              <span className="block truncate text-[0.8125rem] text-muted">{monitor.url.replace(/^https?:\/\//, '')}</span>
            </span>
            <span className="order-3 col-span-2 md:order-none md:col-span-1">
              <CheckStrip checks={monitor.recent_checks} />
            </span>
            <span className="order-4 text-sm tabular-nums md:order-none">
              <span className="block font-medium text-navy">{formatUptime(monitor.uptime_24h)}</span>
              <span className="text-[0.8125rem] text-muted">24h uptime</span>
            </span>
            <span className="order-5 text-right text-sm tabular-nums md:order-none md:text-left">
              <span className="block font-medium text-navy">{formatLatency(monitor.last_latency_ms)}</span>
              <span className="text-[0.8125rem] text-muted">Latest</span>
            </span>
            <span className="order-2 justify-self-end md:order-none md:w-24">
              <StatusBadge status={monitor.status} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
