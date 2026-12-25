import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { accountApi } from './api'
import type { User } from './types'

const SESSION_KEY = ['session'] as const

export function useSession() {
  const query = useQuery({
    queryKey: SESSION_KEY,
    queryFn: accountApi.session,
    staleTime: 5 * 60_000,
    retry: 1,
  })
  return {
    user: query.data?.user ?? null,
    isPending: query.isPending,
    error: query.error,
    refetch: query.refetch,
  }
}

export function useSetSession() {
  const client = useQueryClient()
  return useCallback(
    (user: User | null) => {
      // Never let one account's cached data survive into another's session.
      client.removeQueries({ predicate: (q) => q.queryKey[0] === 'live' })
      client.setQueryData(SESSION_KEY, { user })
    },
    [client],
  )
}

export function useMeta() {
  return useQuery({ queryKey: ['meta'], queryFn: accountApi.meta, staleTime: 60 * 60_000 })
}
