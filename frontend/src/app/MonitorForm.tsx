import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { ErrorState, Field, Notice, SelectField, Spinner } from '@/components/ui'
import { MagneticButton } from '@/glass/MagneticButton'
import { ApiError } from '@/lib/api'
import { formatInterval } from '@/lib/format'
import { useMeta } from '@/lib/session'
import type { HttpMethod, Monitor, MonitorInput } from '@/lib/types'
import { usePageTitle } from '@/lib/usePageTitle'
import { useCreateMonitor, useMonitor, useMonitoring, useUpdateMonitor } from './monitoring'
import { PageHeader, Panel } from './widgets'

export function NewMonitor() {
  usePageTitle('Add monitor')
  const create = useCreateMonitor()
  return <MonitorForm title="Add monitor" submit="Add monitor" save={create.mutateAsync} />
}

export function EditMonitor() {
  usePageTitle('Edit monitor')
  const id = useParams().id!
  const monitor = useMonitor(id)
  const update = useUpdateMonitor(id)
  if (monitor.isPending) return <Spinner label="Loading monitor" />
  if (!monitor.data) return <ErrorState error={monitor.error!} onRetry={() => void monitor.refetch()} />
  return <MonitorForm title="Edit monitor" submit="Save changes" initial={monitor.data} save={update.mutateAsync} />
}

const INTERVALS = [60, 300, 600, 900, 1800, 3600, 21_600, 86_400]

interface MonitorFormProps {
  title: string
  submit: string
  initial?: Monitor
  save: (input: MonitorInput) => Promise<Monitor>
}

function MonitorForm({ title, submit, initial, save }: MonitorFormProps) {
  const { base } = useMonitoring()
  const { data: meta } = useMeta()
  const navigate = useNavigate()
  const [error, setError] = useState<Error | null>(null)
  const [busy, setBusy] = useState(false)
  const fields = error instanceof ApiError ? error.fields : {}
  const cancel = initial ? `${base}/monitors/${initial.id}` : `${base}/monitors`

  const floor = meta?.min_interval_seconds ?? 60
  const current = initial?.interval_seconds ?? Math.max(300, floor)
  const intervals = [...new Set([...INTERVALS.filter((s) => s >= floor), current])].sort((a, b) => a - b)

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const text = (name: string) => String(form.get(name) ?? '').trim()
    const optional = (name: string) => (text(name) === '' ? null : Number(text(name)))
    setBusy(true)
    setError(null)
    try {
      const saved = await save({
        name: text('name'),
        url: text('url'),
        method: text('method') as HttpMethod,
        interval_seconds: Number(text('interval_seconds')),
        timeout_seconds: Number(text('timeout_seconds')),
        failure_threshold: Number(text('failure_threshold')),
        expected_status: optional('expected_status'),
        latency_threshold_ms: optional('latency_threshold_ms'),
      })
      void navigate(`${base}/monitors/${saved.id}`, { replace: Boolean(initial) })
    } catch (cause) {
      setError(cause as Error)
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={title} />
      <Panel className="p-5 sm:p-7">
        <form onSubmit={onSubmit} className="space-y-6">
          {error && <Notice>{error.message}</Notice>}
          <Field label="Name" name="name" required maxLength={80} placeholder="Users API" defaultValue={initial?.name} error={fields.name} autoComplete="off" />
          <Field
            label="URL"
            name="url"
            type="url"
            inputMode="url"
            required
            maxLength={2048}
            placeholder="https://api.example.com/health"
            defaultValue={initial?.url}
            error={fields.url}
            hint="Must be reachable from the public internet."
            autoComplete="off"
          />
          <div className="grid gap-6 sm:grid-cols-2">
            <SelectField label="Check every" name="interval_seconds" defaultValue={current} error={fields.interval_seconds}>
              {intervals.map((seconds) => (
                <option key={seconds} value={seconds}>{formatInterval(seconds)}</option>
              ))}
            </SelectField>
            <SelectField label="Method" name="method" defaultValue={initial?.method ?? 'GET'}>
              <option>GET</option>
              <option>HEAD</option>
            </SelectField>
            <Field label="Expected status" name="expected_status" type="number" min={100} max={599} placeholder="Any 2xx" defaultValue={initial?.expected_status ?? ''} error={fields.expected_status} hint="Leave blank to accept any 2xx." />
            <Field label="Timeout (seconds)" name="timeout_seconds" type="number" required min={1} max={30} defaultValue={initial?.timeout_seconds ?? 10} error={fields.timeout_seconds} />
            <Field label="Failures before an incident" name="failure_threshold" type="number" required min={1} max={10} defaultValue={initial?.failure_threshold ?? 2} error={fields.failure_threshold} hint="In a row. Higher values ignore brief blips." />
            <Field label="Mark as slow above (ms)" name="latency_threshold_ms" type="number" min={1} max={30_000} placeholder="Off" defaultValue={initial?.latency_threshold_ms ?? ''} error={fields.latency_threshold_ms} hint="Leave blank to turn off." />
          </div>
          <div className="flex flex-wrap gap-3 border-t border-line pt-6">
            <MagneticButton type="submit" disabled={busy}>{busy ? 'Saving' : submit}</MagneticButton>
            <MagneticButton to={cancel} variant="secondary">Cancel</MagneticButton>
          </div>
        </form>
      </Panel>
    </div>
  )
}
