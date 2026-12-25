import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, type ReactNode } from 'react'
import { liveApi, type MonitoringApi } from '@/lib/api'
import type { Check, MonitorInput, Range } from '@/lib/types'

interface MonitoringContext {
  api: MonitoringApi
  /** Route prefix: `/app` for real accounts, `/demo` for the sample workspace. */
  base: string
}

const Context = createContext<MonitoringContext>({ api: liveApi, base: '/app' })

export function MonitoringProvider({ children, ...value }: MonitoringContext & { children: ReactNode }) {
  return <Context value={value}>{children}</Context>
}

export const useMonitoring = () => useContext(Context)

/** Live data refreshes itself; React Query pauses this while the tab is hidden. */
function usePolling() {
  return useMonitoring().api.mode === 'live' ? 15_000 : false
}

export function useOverview(range: Range) {
  const { api } = useMonitoring()
  return useQuery({
    queryKey: [api.mode, 'overview', range],
    queryFn: () => api.overview(range),
    refetchInterval: usePolling(),
    placeholderData: (previous) => previous,
  })
}

export function useMonitors() {
  const { api } = useMonitoring()
  return useQuery({
    queryKey: [api.mode, 'monitors'],
    queryFn: () => api.monitors(),
    refetchInterval: usePolling(),
  })
}

export function useMonitor(id: string) {
  const { api } = useMonitoring()
  return useQuery({
    queryKey: [api.mode, 'monitor', id],
    queryFn: () => api.monitor(id),
    // A new monitor's first result lands within seconds, so look for it eagerly.
    refetchInterval: (query) =>
      api.mode === 'live' && (query.state.data?.status === 'pending' ? 2_000 : 15_000),
  })
}

export function useMonitorAnalytics(id: string, range: Range) {
  const { api } = useMonitoring()
  return useQuery({
    queryKey: [api.mode, 'monitor', id, 'analytics', range],
    queryFn: () => api.monitorAnalytics(id, range),
    refetchInterval: usePolling(),
    placeholderData: (previous) => previous,
  })
}

export function useChecks(id: string, before: number | undefined) {
  const { api } = useMonitoring()
  const polling = usePolling()
  return useQuery({
    queryKey: [api.mode, 'monitor', id, 'checks', before ?? 'latest'],
    queryFn: () => api.checks(id, before),
    refetchInterval: before === undefined ? polling : false,
    placeholderData: (previous) => previous,
  })
}

export function useIncidents(monitorId?: string) {
  const { api } = useMonitoring()
  return useQuery({
    queryKey: [api.mode, 'incidents', monitorId ?? 'all'],
    queryFn: () => api.incidents(monitorId),
    refetchInterval: usePolling(),
  })
}

function useMonitoringMutation<Input, Output>(run: (api: MonitoringApi, input: Input) => Promise<Output>) {
  const { api } = useMonitoring()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: Input) => run(api, input),
    // Any change can move the overview, lists and incidents, so refresh them all.
    onSettled: () => client.invalidateQueries({ queryKey: [api.mode] }),
  })
}

export const useCreateMonitor = () =>
  useMonitoringMutation((api, input: MonitorInput) => api.createMonitor(input))
export const useUpdateMonitor = (id: string) =>
  useMonitoringMutation((api, input: Partial<MonitorInput> & { is_active?: boolean }) =>
    api.updateMonitor(id, input),
  )
export const useDeleteMonitor = () => {
  const { api } = useMonitoring()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.deleteMonitor(id),
    // The deleted monitor's page is still mounted, so its own queries are left alone:
    // refreshing them would only produce 404s.
    onSuccess: (_, id) =>
      client.invalidateQueries({
        queryKey: [api.mode],
        predicate: (query) => !query.queryKey.includes(id),
      }),
  })
}
export const useRunCheck = (id: string) => useMonitoringMutation<void, Check>((api) => api.runCheck(id))
export const useAcknowledge = () =>
  useMonitoringMutation((api, id: string) => api.acknowledgeIncident(id))
