import { describe, expect, it } from 'vitest'
import { createDemoApi } from './demo'

describe('demo data', () => {
  const api = createDemoApi(Date.parse('2026-01-15T12:03:00Z'))

  it('is internally consistent', async () => {
    const overview = await api.overview('24h')
    const incidents = await api.incidents()
    expect(overview.open_incidents).toBe(incidents.filter((i) => !i.resolved_at).length)
    expect(overview.monitors.down).toBe(overview.open_incidents)
    const { uptime, total_checks, failed_checks } = overview
    expect(uptime).toBeCloseTo((total_checks - failed_checks) / total_checks)
  })

  it('refuses changes', async () => {
    await expect(api.deleteMonitor('demo-0')).rejects.toThrow(/read-only/)
  })
})
