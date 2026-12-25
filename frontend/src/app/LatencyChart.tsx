import { useMemo } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatDateTime, formatLatency } from '@/lib/format'
import type { Analytics } from '@/lib/types'

interface Row {
  time: number
  latency: number | null
  checks: number
  failures: number
}

const hour = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
const day = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })

function ChartTooltip({ active, payload }: { active?: boolean; payload?: ReadonlyArray<{ payload?: Row }> }) {
  const row = payload?.[0]?.payload
  if (!active || !row) return null
  return (
    <div className="rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm shadow-lift">
      <p className="text-[0.8125rem] text-muted">{formatDateTime(new Date(row.time).toISOString())}</p>
      <p className="font-semibold text-navy">{row.latency === null ? 'No successful checks' : formatLatency(row.latency)}</p>
      <p className="text-[0.8125rem] text-muted">
        {row.checks} {row.checks === 1 ? 'check' : 'checks'}
        {row.failures > 0 && <span className="text-bad">, {row.failures} failed</span>}
      </p>
    </div>
  )
}

/** Average response time per bucket. Gaps mean nothing succeeded; they are never bridged. */
export default function LatencyChart({ data }: { data: Analytics }) {
  const rows = useMemo<Row[]>(
    () =>
      data.series.map((p) => ({
        time: Date.parse(p.t),
        latency: p.avg_latency_ms,
        checks: p.checks,
        failures: p.failures,
      })),
    [data.series],
  )
  // A point with no neighbours has no line to sit on, so it needs its own dot.
  const isolated = (i: number) => rows[i]?.latency != null && rows[i - 1]?.latency == null && rows[i + 1]?.latency == null
  const tick = data.range === '24h' ? hour : day

  if (data.total_checks === 0) {
    return (
      <p className="grid h-64 place-items-center px-6 text-center text-sm text-muted">
        No checks in this period. Response times appear here as checks run.
      </p>
    )
  }
  return (
    <>
      <div className="h-64 px-2 pt-4 pb-2" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={rows} margin={{ top: 6, right: 14, bottom: 0, left: 0 }} accessibilityLayer={false}>
            <defs>
              <linearGradient id="latency-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#3f6da6" stopOpacity={0.24} />
                <stop offset="1" stopColor="#3f6da6" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="#e3eaf2" />
            <XAxis
              dataKey="time"
              type="number"
              scale="time"
              domain={['dataMin', 'dataMax']}
              tickFormatter={(value: number) => tick.format(value)}
              tick={{ fill: '#4b5f7c', fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: '#d3dfec' }}
              minTickGap={56}
            />
            <YAxis
              width={64}
              domain={[0, 'auto']}
              tickFormatter={(value: number) => formatLatency(value)}
              tick={{ fill: '#4b5f7c', fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              tickCount={5}
            />
            <Tooltip content={<ChartTooltip />} cursor={{ stroke: '#9db9d8', strokeDasharray: '4 4' }} />
            <Area
              type="monotone"
              dataKey="latency"
              stroke="#3f6da6"
              strokeWidth={2}
              fill="url(#latency-area)"
              connectNulls={false}
              isAnimationActive={false}
              dot={({ cx, cy, index }: { cx?: number; cy?: number; index?: number }) =>
                index !== undefined && isolated(index) ? (
                  <circle key={index} cx={cx} cy={cy} r={3.5} fill="#3f6da6" />
                ) : (
                  <g key={index} />
                )
              }
              activeDot={{ r: 5, fill: '#3f6da6', stroke: '#fff', strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <details className="border-t border-line px-5 py-3 text-sm">
        <summary className="min-h-8 content-center font-medium text-steel">View as table</summary>
        <div className="mt-2 max-h-72 overflow-auto" tabIndex={0} role="region" aria-label="Response time table">
          <table className="w-full text-left">
            <thead className="text-muted">
              <tr>
                <th className="py-1.5 pr-4 font-medium">Period starting</th>
                <th className="py-1.5 pr-4 font-medium">Average</th>
                <th className="py-1.5 pr-4 font-medium">Checks</th>
                <th className="py-1.5 font-medium">Failed</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {rows.filter((row) => row.checks > 0).map((row) => (
                <tr key={row.time} className="border-t border-line">
                  <td className="py-1.5 pr-4">{formatDateTime(new Date(row.time).toISOString())}</td>
                  <td className="py-1.5 pr-4">{formatLatency(row.latency)}</td>
                  <td className="py-1.5 pr-4">{row.checks}</td>
                  <td className="py-1.5">{row.failures}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  )
}
