import { ArrowLeft, Pause, Pencil, Play, RefreshCw, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ErrorState, Notice, Spinner } from '@/components/ui'
import { MagneticButton } from '@/glass/MagneticButton'
import { cn } from '@/lib/cn'
import { formatDateTime, formatInterval, formatLatency, formatUptime } from '@/lib/format'
import type { Monitor, Range } from '@/lib/types'
import { usePageTitle } from '@/lib/usePageTitle'
import { IncidentList } from './Incidents'
import LatencyChart from './LatencyChart'
import {
  useChecks,
  useDeleteMonitor,
  useIncidents,
  useMonitor,
  useMonitorAnalytics,
  useMonitoring,
  useRunCheck,
  useUpdateMonitor,
} from './monitoring'
import { Ago, Panel, RangePicker, StatTile, StatusBadge } from './widgets'

export default function MonitorDetail() {
  const id = useParams().id!
  const { base, api } = useMonitoring()
  const monitor = useMonitor(id)
  const [range, setRange] = useState<Range>('24h')
  const analytics = useMonitorAnalytics(id, range)
  const incidents = useIncidents(id)
  usePageTitle(monitor.data?.name ?? 'Monitor')

  if (monitor.isPending) return <Spinner label="Loading monitor" />
  if (!monitor.data) return <ErrorState error={monitor.error!} onRetry={() => void monitor.refetch()} />
  const data = monitor.data
  const stats = analytics.data

  return (
    <>
      <Link to={`${base}/monitors`} className="mb-3 inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-steel hover:text-navy">
        <ArrowLeft className="size-4" aria-hidden="true" /> Monitors
      </Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[1.75rem] leading-tight font-semibold tracking-[-0.03em] break-words text-navy">{data.name}</h1>
            <StatusBadge status={data.status} />
          </div>
          <p className="mt-1.5 text-sm break-all text-muted">{data.method} {data.url}</p>
          <p className="mt-1 text-sm text-muted">
            Checked every {formatInterval(data.interval_seconds)}. Last check: <Ago at={data.last_checked_at} />
          </p>
        </div>
        {api.mode === 'live' && <Actions monitor={data} />}
      </div>

      {data.last_error && (
        <Notice tone={data.status === 'down' ? 'bad' : 'warn'} className="mb-5">
          Latest check failed: {data.last_error}
        </Notice>
      )}

      <div className="mb-5"><RangePicker value={range} onChange={setRange} /></div>
      {stats ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <StatTile label="Uptime" value={formatUptime(stats.uptime)} note={`${stats.failed_checks.toLocaleString()} of ${stats.total_checks.toLocaleString()} checks failed`} />
            <StatTile label="Average response" value={formatLatency(stats.avg_latency_ms)} />
            <StatTile label="95th percentile" value={formatLatency(stats.p95_latency_ms)} note={data.latency_threshold_ms ? `Limit ${formatLatency(data.latency_threshold_ms)}` : ''} />
            <StatTile label="Latest response" value={formatLatency(data.last_latency_ms)} note={data.last_status_code ? `Status ${data.last_status_code}` : ''} />
          </div>
          <Panel title="Average response time" className="mt-5">
            <LatencyChart data={stats} />
          </Panel>
        </>
      ) : analytics.error ? (
        <ErrorState error={analytics.error} onRetry={() => void analytics.refetch()} />
      ) : (
        <Spinner />
      )}
      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
        <CheckHistory id={id} />
        <Panel title="Incidents">
          {incidents.data ? <IncidentList incidents={incidents.data} /> : incidents.error ? <ErrorState error={incidents.error} onRetry={() => void incidents.refetch()} /> : <Spinner />}
        </Panel>
      </div>
    </>
  )
}

const actionClass =
  'inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#cbd8e7] bg-white/80 px-3.5 text-sm font-medium text-navy transition-colors hover:border-steel disabled:opacity-55'

function Actions({ monitor }: { monitor: Monitor }) {
  const { base } = useMonitoring()
  const navigate = useNavigate()
  const run = useRunCheck(monitor.id)
  const update = useUpdateMonitor(monitor.id)
  const remove = useDeleteMonitor()
  const dialog = useRef<HTMLDialogElement>(null)
  const error = run.error ?? update.error

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={actionClass} disabled={run.isPending || !monitor.is_active} onClick={() => run.mutate()}>
          <RefreshCw className={cn('size-4', run.isPending && 'animate-spin')} aria-hidden="true" />
          {run.isPending ? 'Checking' : 'Check now'}
        </button>
        <button type="button" className={actionClass} disabled={update.isPending} onClick={() => update.mutate({ is_active: !monitor.is_active })}>
          {monitor.is_active ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
          {monitor.is_active ? 'Pause' : 'Resume'}
        </button>
        <Link className={actionClass} to={`${base}/monitors/${monitor.id}/edit`}>
          <Pencil className="size-4" aria-hidden="true" /> Edit
        </Link>
        <button type="button" className={cn(actionClass, '!text-bad hover:border-bad')} onClick={() => dialog.current?.showModal()}>
          <Trash2 className="size-4" aria-hidden="true" /> Delete
        </button>
      </div>
      {error && <p role="alert" className="mt-2 max-w-sm text-sm text-bad">{error.message}</p>}
      <dialog
        ref={dialog}
        aria-labelledby="delete-title"
        className="m-auto w-[min(27rem,calc(100vw-2.5rem))] rounded-2xl border border-line bg-white p-6 text-ink shadow-lift backdrop:bg-navy/35 backdrop:backdrop-blur-sm"
      >
        <h2 id="delete-title" className="text-lg font-semibold text-navy">Delete {monitor.name}?</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Its check history and incidents are deleted too. This cannot be undone.
        </p>
        {remove.error && <Notice className="mt-4">{remove.error.message}</Notice>}
        <div className="mt-6 flex justify-end gap-3">
          <MagneticButton variant="secondary" autoFocus onClick={() => dialog.current?.close()}>Keep monitor</MagneticButton>
          <MagneticButton
            variant="danger"
            disabled={remove.isPending}
            onClick={() => remove.mutate(monitor.id, { onSuccess: () => void navigate(`${base}/monitors`, { replace: true }) })}
          >
            {remove.isPending ? 'Deleting' : 'Delete monitor'}
          </MagneticButton>
        </div>
      </dialog>
    </div>
  )
}

function CheckHistory({ id }: { id: string }) {
  // Cursor stack: the last entry is the page on screen, earlier ones lead back to the latest.
  const [cursors, setCursors] = useState<number[]>([])
  const { data, error, refetch, isPlaceholderData } = useChecks(id, cursors.at(-1))
  return (
    <Panel title="Check history">
      {!data ? (
        error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Spinner />
      ) : data.items.length === 0 ? (
        <p className="px-5 py-12 text-center text-sm text-muted">No checks yet.</p>
      ) : (
        <>
          <div className={cn('overflow-x-auto px-5 pt-3 transition-opacity', isPlaceholderData && 'opacity-50')}>
            <table className="w-full text-left text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="py-2 pr-4 font-medium">Time</th>
                  <th className="py-2 pr-4 font-medium">Result</th>
                  <th className="hidden py-2 pr-4 text-right font-medium sm:table-cell">Status</th>
                  <th className="py-2 text-right font-medium">Response</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {data.items.map((check) => (
                  <tr key={check.id} className="border-t border-line align-top">
                    <td className="py-2.5 pr-4 whitespace-nowrap">{formatDateTime(check.checked_at)}</td>
                    <td className="py-2.5 pr-4">
                      <span className={cn('font-medium', check.ok ? 'text-ok' : 'text-bad')}>{check.ok ? 'Passed' : 'Failed'}</span>
                      {check.source === 'manual' && <span className="text-muted"> (manual)</span>}
                      {check.error && <span className="block text-[0.8125rem] text-muted">{check.error}</span>}
                    </td>
                    <td className="hidden py-2.5 pr-4 text-right sm:table-cell">{check.status_code ?? '—'}</td>
                    <td className="py-2.5 text-right whitespace-nowrap">{formatLatency(check.latency_ms)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-between border-t border-line px-5 py-3">
            <button type="button" className={actionClass} disabled={cursors.length === 0} onClick={() => setCursors((c) => c.slice(0, -1))}>Newer</button>
            <button type="button" className={actionClass} disabled={data.next_before === null || isPlaceholderData} onClick={() => setCursors((c) => [...c, data.next_before!])}>Older</button>
          </div>
        </>
      )}
    </Panel>
  )
}
