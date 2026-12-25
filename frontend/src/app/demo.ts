/**
 * Sample workspace behind /demo. Everything here is generated in the browser and is
 * labelled as sample data wherever it is shown. It never mixes with live data: the
 * two sources use separate query keys and separate routes.
 */
import { ApiError, type MonitoringApi } from '@/lib/api'
import type { Analytics, Check, Incident, Monitor, MonitorStatus, Range, SeriesPoint } from '@/lib/types'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const INTERVAL = 5 * MINUTE

const RANGES: Record<Range, { window: number; bucket: number }> = {
  '24h': { window: 24 * HOUR, bucket: 30 * MINUTE },
  '7d': { window: 7 * 24 * HOUR, bucket: 3 * HOUR },
  '30d': { window: 30 * 24 * HOUR, bucket: 12 * HOUR },
}

interface Outage {
  start: number
  end: number | null
  cause: string
  acknowledged?: boolean
}

interface Spec {
  name: string
  path: string
  latency: number
  status: MonitorStatus
  outages: Outage[]
}

/** Deterministic noise in 0..1, so numbers agree between views. */
function noise(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43_758.5453
  return x - Math.floor(x)
}

export function createDemoApi(now = Date.now()): MonitoringApi {
  const last = Math.floor(now / INTERVAL) * INTERVAL
  const ago = (ms: number) => last - ms

  const specs: Spec[] = [
    { name: 'Users API', path: 'users', latency: 118, status: 'up', outages: [] },
    { name: 'Auth API', path: 'auth', latency: 86, status: 'up', outages: [
      { start: ago(9 * 24 * HOUR), end: ago(9 * 24 * HOUR - 25 * MINUTE), cause: 'No response within 10 seconds' },
    ] },
    { name: 'Payments API', path: 'payments', latency: 214, status: 'up', outages: [
      { start: ago(9 * HOUR), end: ago(9 * HOUR - 40 * MINUTE), cause: 'Returned 503, expected a 2xx status', acknowledged: true },
    ] },
    { name: 'Search API', path: 'search', latency: 470, status: 'degraded', outages: [] },
    { name: 'Webhooks', path: 'webhooks', latency: 152, status: 'down', outages: [
      { start: ago(20 * MINUTE), end: null, cause: 'Returned 502, expected a 2xx status' },
    ] },
  ]

  const isDown = (spec: Spec, t: number) =>
    spec.outages.find((o) => t >= o.start && (o.end === null || t < o.end))

  const checkAt = (index: number, t: number): Check => {
    const spec = specs[index]!
    const outage = isDown(spec, t)
    const slot = t / INTERVAL
    const daily = 1 + 0.16 * Math.sin((t / (24 * HOUR)) * 2 * Math.PI)
    const spike = noise(slot * 1.7 + index) > 0.985 ? 1.9 : 1
    const latency = Math.round(spec.latency * daily * spike * (0.86 + 0.28 * noise(slot + index * 97)))
    const code = outage ? Number(/Returned (\d+)/.exec(outage.cause)?.[1] ?? 0) || null : 200
    return {
      id: slot,
      checked_at: new Date(t).toISOString(),
      ok: !outage,
      status_code: code,
      latency_ms: outage ? (code ? 34 : null) : latency,
      error: outage?.cause ?? null,
      source: 'scheduled',
    }
  }

  const analyse = (indexes: number[], range: Range): Analytics => {
    const { window, bucket } = RANGES[range]
    const start = Math.floor((now - window) / bucket) * bucket + bucket
    const series: SeriesPoint[] = []
    const latencies: number[] = []
    let total = 0
    let failed = 0
    for (let from = start; from <= now; from += bucket) {
      let checks = 0
      let failures = 0
      let sum = 0
      for (let t = from; t < from + bucket && t <= now; t += INTERVAL) {
        for (const index of indexes) {
          const check = checkAt(index, t)
          checks++
          if (check.ok) {
            sum += check.latency_ms!
            latencies.push(check.latency_ms!)
          } else failures++
        }
      }
      total += checks
      failed += failures
      const passed = checks - failures
      series.push({ t: new Date(from).toISOString(), checks, failures, avg_latency_ms: passed ? sum / passed : null })
    }
    latencies.sort((a, b) => a - b)
    return {
      range,
      bucket_seconds: bucket / 1000,
      total_checks: total,
      failed_checks: failed,
      uptime: total ? (total - failed) / total : null,
      avg_latency_ms: latencies.length ? latencies.reduce((a, b) => a + b, 0) / latencies.length : null,
      p95_latency_ms: latencies[Math.floor(latencies.length * 0.95)] ?? null,
      series,
    }
  }

  const present = (index: number): Monitor => {
    const spec = specs[index]!
    const latest = checkAt(index, last)
    return {
      id: `demo-${index}`,
      name: spec.name,
      url: `https://api.example.com/v1/${spec.path}`,
      method: 'GET',
      expected_status: null,
      interval_seconds: INTERVAL / 1000,
      timeout_seconds: 10,
      latency_threshold_ms: 400,
      failure_threshold: 2,
      is_active: true,
      status: spec.status,
      last_checked_at: latest.checked_at,
      last_latency_ms: latest.latency_ms,
      last_status_code: latest.status_code,
      last_error: latest.error,
      created_at: new Date(ago(30 * 24 * HOUR)).toISOString(),
      uptime_24h: analyse([index], '24h').uptime,
      recent_checks: Array.from({ length: 30 }, (_, i) => checkAt(index, last - (29 - i) * INTERVAL)),
    }
  }

  const indexOf = (id: string) => {
    const index = Number(id.replace('demo-', ''))
    if (!specs[index]) throw new ApiError(404, 'That monitor does not exist.')
    return index
  }

  const incidents: Incident[] = specs
    .flatMap((spec, index) =>
      spec.outages.map((outage, i) => ({
        id: `demo-${index}-${i}`,
        monitor_id: `demo-${index}`,
        monitor_name: spec.name,
        started_at: new Date(outage.start).toISOString(),
        acknowledged_at: outage.acknowledged ? new Date(outage.start + 6 * MINUTE).toISOString() : null,
        resolved_at: outage.end === null ? null : new Date(outage.end).toISOString(),
        resolution: outage.end === null ? null : ('recovered' as const),
        cause: outage.cause,
      })),
    )
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))

  const readOnly = () =>
    Promise.reject(new ApiError(403, 'The demo is read-only. Create a free account to add monitors.'))

  return {
    mode: 'demo',
    overview: async (range) => {
      const counts: Record<MonitorStatus, number> = { pending: 0, up: 0, degraded: 0, down: 0, paused: 0 }
      for (const spec of specs) counts[spec.status]++
      return {
        ...analyse(specs.map((_, i) => i), range),
        monitors: counts,
        open_incidents: incidents.filter((i) => !i.resolved_at).length,
      }
    },
    monitors: async () => specs.map((_, i) => present(i)),
    monitor: async (id) => present(indexOf(id)),
    monitorAnalytics: async (id, range) => analyse([indexOf(id)], range),
    checks: async (id, before) => {
      const index = indexOf(id)
      const from = before === undefined ? last : (before - 1) * INTERVAL
      const items = Array.from({ length: 20 }, (_, i) => checkAt(index, from - i * INTERVAL))
      return { items, next_before: items.at(-1)!.id }
    },
    incidents: async (id) => incidents.filter((i) => !id || i.monitor_id === id),
    createMonitor: readOnly,
    updateMonitor: readOnly,
    deleteMonitor: readOnly,
    runCheck: readOnly,
    acknowledgeIncident: readOnly,
  }
}
