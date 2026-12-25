import { ArrowRight, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { ErrorState, Spinner } from '@/components/ui'
import { MagneticButton } from '@/glass/MagneticButton'
import { formatLatency, formatUptime } from '@/lib/format'
import type { Range } from '@/lib/types'
import { usePageTitle } from '@/lib/usePageTitle'
import { IncidentList } from './Incidents'
import LatencyChart from './LatencyChart'
import { MonitorList } from './Monitors'
import { useIncidents, useMonitoring, useMonitors, useOverview } from './monitoring'
import { PageHeader, Panel, RangePicker, StatTile } from './widgets'

export default function Overview() {
  usePageTitle('Overview')
  const { api, base } = useMonitoring()
  const [range, setRange] = useState<Range>('24h')
  const overview = useOverview(range)
  const monitors = useMonitors()
  const incidents = useIncidents()
  const data = overview.data

  if (overview.isPending || monitors.isPending) return <Spinner label="Loading overview" />
  if (!data || !monitors.data) {
    return <ErrorState error={(overview.error ?? monitors.error)!} onRetry={() => { void overview.refetch(); void monitors.refetch() }} />
  }
  if (monitors.data.length === 0) return <FirstMonitor />

  const { up, degraded, down, paused } = data.monitors
  const responding = up + degraded
  const notes = [down && `${down} down`, degraded && `${degraded} slow`, paused && `${paused} paused`].filter(Boolean)

  return (
    <>
      <PageHeader title="Overview">
        <div className="flex flex-wrap items-center gap-3">
          <RangePicker value={range} onChange={setRange} />
          {api.mode === 'live' && (
            <MagneticButton to={`${base}/monitors/new`} size="sm">
              <Plus className="size-4.5" aria-hidden="true" /> Add monitor
            </MagneticButton>
          )}
        </div>
      </PageHeader>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatTile
          label="Uptime"
          value={formatUptime(data.uptime)}
          note={data.total_checks ? `${data.failed_checks.toLocaleString()} of ${data.total_checks.toLocaleString()} checks failed` : 'No checks yet'}
        />
        <StatTile label="Responding" value={`${responding} of ${monitors.data.length}`} note={notes.join(', ') || 'All healthy'} />
        <StatTile label="Average response" value={formatLatency(data.avg_latency_ms)} note={data.p95_latency_ms === null ? '' : `95th percentile ${formatLatency(data.p95_latency_ms)}`} />
        <StatTile label="Open incidents" value={data.open_incidents} note={data.open_incidents ? <Link className="font-medium text-bad underline underline-offset-2" to={`${base}/incidents`}>Review now</Link> : 'Nothing needs attention'} />
      </div>
      <Panel title="Average response time" className="mt-5">
        <LatencyChart data={data} />
      </Panel>
      <div className="mt-5 grid items-start gap-5 xl:grid-cols-[1.6fr_1fr]">
        <Panel title="Monitors" action={<MoreLink to={`${base}/monitors`}>All monitors</MoreLink>}>
          <MonitorList monitors={monitors.data.slice(0, 6)} />
        </Panel>
        <Panel title="Recent incidents" action={<MoreLink to={`${base}/incidents`}>All incidents</MoreLink>}>
          {incidents.data ? <IncidentList incidents={incidents.data.slice(0, 4)} compact /> : incidents.error ? <ErrorState error={incidents.error} onRetry={() => void incidents.refetch()} /> : <Spinner />}
        </Panel>
      </div>
    </>
  )
}

function MoreLink({ to, children }: { to: string; children: string }) {
  return (
    <Link to={to} className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-steel hover:text-navy">
      {children} <ArrowRight className="size-4" aria-hidden="true" />
    </Link>
  )
}

export function FirstMonitor() {
  return (
    <Panel className="mx-auto mt-8 max-w-2xl px-6 py-14 text-center">
      <h1 className="text-2xl font-semibold tracking-[-0.025em] text-navy">Add your first monitor</h1>
      <p className="mx-auto mt-3 max-w-md leading-relaxed text-muted">
        Give APIWatch a public URL. The first check runs within seconds, and results show up here.
      </p>
      <MagneticButton to="/app/monitors/new" size="lg" className="mt-7">
        <Plus className="size-5" aria-hidden="true" /> Add monitor
      </MagneticButton>
    </Panel>
  )
}
