/** Mirrors backend/app/schemas.py. */

export type MonitorStatus = 'pending' | 'up' | 'degraded' | 'down' | 'paused'
export type HttpMethod = 'GET' | 'HEAD'
export type Range = '24h' | '7d' | '30d'

export interface User {
  id: string
  email: string
  name: string
  email_verified: boolean
  alerts_enabled: boolean
  created_at: string
}

export interface Meta {
  max_monitors: number
  min_interval_seconds: number
  retention_days: number
  email_enabled: boolean
}

export interface MonitorInput {
  name: string
  url: string
  method: HttpMethod
  expected_status: number | null
  interval_seconds: number
  timeout_seconds: number
  latency_threshold_ms: number | null
  failure_threshold: number
}

export interface RecentCheck {
  checked_at: string
  ok: boolean
  latency_ms: number | null
}

export interface Monitor extends MonitorInput {
  id: string
  is_active: boolean
  status: MonitorStatus
  last_checked_at: string | null
  last_latency_ms: number | null
  last_status_code: number | null
  last_error: string | null
  created_at: string
  /** Fraction 0..1 of successful checks in the last 24 hours; null without data. */
  uptime_24h: number | null
  /** Oldest first. */
  recent_checks: RecentCheck[]
}

export interface Check {
  id: number
  checked_at: string
  ok: boolean
  status_code: number | null
  latency_ms: number | null
  error: string | null
  source: 'scheduled' | 'manual'
}

export interface CheckPage {
  items: Check[]
  next_before: number | null
}

export interface Incident {
  id: string
  monitor_id: string
  monitor_name: string
  started_at: string
  acknowledged_at: string | null
  resolved_at: string | null
  resolution: 'recovered' | 'paused' | 'edited' | null
  cause: string
}

export interface SeriesPoint {
  t: string
  checks: number
  failures: number
  avg_latency_ms: number | null
}

export interface Analytics {
  range: Range
  bucket_seconds: number
  total_checks: number
  failed_checks: number
  uptime: number | null
  avg_latency_ms: number | null
  p95_latency_ms: number | null
  series: SeriesPoint[]
}

export interface Overview extends Analytics {
  monitors: Record<MonitorStatus, number>
  open_incidents: number
}
