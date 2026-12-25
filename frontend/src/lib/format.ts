/** Never rounds an imperfect result up to 100%. */
export function formatUptime(value: number | null): string {
  if (value === null) return '—'
  if (value === 1) return '100%'
  return `${(Math.floor(value * 10_000) / 100).toFixed(2)}%`
}

export function formatLatency(ms: number | null): string {
  if (ms === null) return '—'
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`
}

const plural = (n: number, unit: string) => (n === 1 ? unit : `${n} ${unit}s`)

/** "minute", "5 minutes": reads naturally after "every". */
export function formatInterval(seconds: number): string {
  if (seconds % 3600 === 0) return plural(seconds / 3600, 'hour')
  if (seconds % 60 === 0) return plural(seconds / 60, 'minute')
  return plural(seconds, 'second')
}

export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ${minutes % 60}m`
  return `${Math.floor(hours / 24)}d ${hours % 24}h`
}

export function formatAgo(iso: string | null, now = Date.now()): string {
  if (!iso) return 'Never'
  const seconds = Math.round((now - Date.parse(iso)) / 1000)
  if (seconds < 5) return 'Just now'
  if (seconds < 60) return `${seconds}s ago`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h ago`
  return `${Math.floor(seconds / 86_400)}d ago`
}

const dateTime = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
export const formatDateTime = (iso: string) => dateTime.format(new Date(iso))
