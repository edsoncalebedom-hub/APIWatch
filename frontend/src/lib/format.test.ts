import { describe, expect, it } from 'vitest'
import { formatAgo, formatDuration, formatInterval, formatLatency, formatUptime } from './format'

describe('format', () => {
  it('never rounds an outage away', () => {
    expect(formatUptime(1)).toBe('100%')
    expect(formatUptime(0.99999)).toBe('99.99%')
    expect(formatUptime(0)).toBe('0.00%')
    expect(formatUptime(null)).toBe('—')
  })
  it('formats latency, intervals and durations', () => {
    expect(formatLatency(142.4)).toBe('142 ms')
    expect(formatLatency(1500)).toBe('1.50 s')
    expect(formatInterval(60)).toBe('minute')
    expect(formatInterval(300)).toBe('5 minutes')
    expect(formatInterval(3600)).toBe('hour')
    expect(formatDuration(61_000)).toBe('1m 1s')
    expect(formatDuration(90_000_000)).toBe('1d 1h')
  })
  it('formats relative times', () => {
    const now = Date.parse('2026-01-01T12:00:00Z')
    expect(formatAgo(null, now)).toBe('never')
    expect(formatAgo('2026-01-01T11:57:00Z', now)).toBe('3m ago')
  })
})
