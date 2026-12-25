import { CircleCheck } from 'lucide-react'
import { Link } from 'react-router'
import { ErrorState, Spinner } from '@/components/ui'
import { formatDateTime, formatDuration } from '@/lib/format'
import type { Incident } from '@/lib/types'
import { usePageTitle } from '@/lib/usePageTitle'
import { useAcknowledge, useIncidents, useMonitoring } from './monitoring'
import { Ago, PageHeader, Panel } from './widgets'

export default function Incidents() {
  usePageTitle('Incidents')
  const { data, isPending, error, refetch } = useIncidents()
  if (isPending) return <Spinner label="Loading incidents" />
  if (!data) return <ErrorState error={error!} onRetry={() => void refetch()} />
  const open = data.filter((i) => !i.resolved_at)
  const closed = data.filter((i) => i.resolved_at)
  return (
    <>
      <PageHeader title="Incidents" />
      {open.length > 0 && (
        <Panel title="Open" className="mb-5">
          <IncidentList incidents={open} />
        </Panel>
      )}
      <Panel title="Resolved">
        <IncidentList incidents={closed} />
      </Panel>
    </>
  )
}

const resolutions = { recovered: 'Recovered', paused: 'Closed when paused', edited: 'Closed when edited' }

export function IncidentList({ incidents, compact }: { incidents: Incident[]; compact?: boolean }) {
  const { api, base } = useMonitoring()
  const acknowledge = useAcknowledge()
  if (incidents.length === 0) {
    return (
      <p className="flex items-center justify-center gap-2 px-5 py-12 text-sm text-muted">
        <CircleCheck className="size-5 text-ok" aria-hidden="true" /> No incidents recorded.
      </p>
    )
  }
  return (
    <ul className="divide-y divide-line px-5 py-2">
      {incidents.map((incident) => (
        <li key={incident.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 py-4">
          <div className="min-w-0 flex-1 basis-56">
            <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <Link to={`${base}/monitors/${incident.monitor_id}`} className="font-medium text-navy hover:text-steel">
                {incident.monitor_name}
              </Link>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${incident.resolved_at ? 'bg-ok-soft text-ok' : 'bg-bad-soft text-bad'}`}>
                {incident.resolved_at ? resolutions[incident.resolution ?? 'recovered'] : 'Open'}
              </span>
              {incident.acknowledged_at && !incident.resolved_at && (
                <span className="rounded-full bg-sky px-2 py-0.5 text-xs font-medium text-navy-2">Acknowledged</span>
              )}
            </p>
            <p className="mt-1 text-sm break-words text-ink">{incident.cause}</p>
            <p className="mt-1 text-[0.8125rem] text-muted">
              {incident.resolved_at ? (
                <>
                  {formatDateTime(incident.started_at)}, lasted{' '}
                  {formatDuration(Date.parse(incident.resolved_at) - Date.parse(incident.started_at))}
                </>
              ) : (
                <>Started <Ago at={incident.started_at} /></>
              )}
            </p>
          </div>
          {!compact && api.mode === 'live' && !incident.resolved_at && !incident.acknowledged_at && (
            <button
              type="button"
              disabled={acknowledge.isPending}
              onClick={() => acknowledge.mutate(incident.id)}
              className="min-h-10 rounded-lg border border-[#cbd8e7] bg-white px-4 text-sm font-medium text-navy hover:border-steel"
            >
              Acknowledge
            </button>
          )}
        </li>
      ))}
      {acknowledge.error && <li role="alert" className="py-3 text-sm text-bad">{acknowledge.error.message}</li>}
    </ul>
  )
}
