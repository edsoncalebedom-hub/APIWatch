import type {
  Analytics,
  Check,
  CheckPage,
  Incident,
  Meta,
  Monitor,
  MonitorInput,
  Overview,
  Range,
  User,
} from './types'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

interface ValidationIssue {
  loc: Array<string | number>
  msg: string
}

async function toError(response: Response): Promise<ApiError> {
  let detail: unknown
  try {
    detail = ((await response.json()) as { detail?: unknown }).detail
  } catch {
    // Not JSON: a proxy or gateway error page.
  }
  if (Array.isArray(detail)) {
    const fields: Record<string, string> = {}
    for (const issue of detail as ValidationIssue[]) {
      fields[String(issue.loc.at(-1))] = issue.msg.replace(/^Value error, /, '')
    }
    return new ApiError(response.status, 'Check the highlighted fields.', fields)
  }
  if (typeof detail === 'string') return new ApiError(response.status, detail)
  return new ApiError(response.status, 'APIWatch could not complete that request. Try again shortly.')
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        // Required by the API on every state-changing call; a cross-site form cannot send it.
        'X-APIWatch-Client': 'web',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'Could not reach APIWatch. Check your connection and try again.')
  }
  if (!response.ok) throw await toError(response)
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T)
}

/** Everything the dashboard needs. Implemented by the live API and by the demo. */
export interface MonitoringApi {
  readonly mode: 'live' | 'demo'
  overview(range: Range): Promise<Overview>
  monitors(): Promise<Monitor[]>
  monitor(id: string): Promise<Monitor>
  monitorAnalytics(id: string, range: Range): Promise<Analytics>
  checks(id: string, before?: number): Promise<CheckPage>
  incidents(monitorId?: string): Promise<Incident[]>
  createMonitor(input: MonitorInput): Promise<Monitor>
  updateMonitor(id: string, input: Partial<MonitorInput> & { is_active?: boolean }): Promise<Monitor>
  deleteMonitor(id: string): Promise<void>
  runCheck(id: string): Promise<Check>
  acknowledgeIncident(id: string): Promise<Incident>
}

export const liveApi: MonitoringApi = {
  mode: 'live',
  overview: (range) => request('GET', `/analytics/overview?range=${range}`),
  monitors: () => request('GET', '/monitors'),
  monitor: (id) => request('GET', `/monitors/${id}`),
  monitorAnalytics: (id, range) => request('GET', `/monitors/${id}/analytics?range=${range}`),
  checks: (id, before) =>
    request('GET', `/monitors/${id}/checks?limit=20${before ? `&before=${before}` : ''}`),
  incidents: (monitorId) => request('GET', `/incidents${monitorId ? `?monitor_id=${monitorId}` : ''}`),
  createMonitor: (input) => request('POST', '/monitors', input),
  updateMonitor: (id, input) => request('PATCH', `/monitors/${id}`, input),
  deleteMonitor: (id) => request('DELETE', `/monitors/${id}`),
  runCheck: (id) => request('POST', `/monitors/${id}/check`),
  acknowledgeIncident: (id) => request('POST', `/incidents/${id}/acknowledge`),
}

export const accountApi = {
  meta: () => request<Meta>('GET', '/meta'),
  session: () => request<{ user: User | null }>('GET', '/auth/session'),
  register: (body: { name: string; email: string; password: string }) =>
    request<User>('POST', '/auth/register', body),
  login: (body: { email: string; password: string }) => request<User>('POST', '/auth/login', body),
  logout: () => request<void>('POST', '/auth/logout'),
  updateProfile: (body: { name?: string; alerts_enabled?: boolean }) =>
    request<User>('PATCH', '/auth/me', body),
  changePassword: (body: { current_password: string; new_password: string }) =>
    request<void>('POST', '/auth/change-password', body),
  deleteAccount: (body: { password: string }) => request<void>('POST', '/auth/delete-account', body),
  forgotPassword: (body: { email: string }) => request<void>('POST', '/auth/forgot-password', body),
  resetPassword: (body: { token: string; password: string }) =>
    request<void>('POST', '/auth/reset-password', body),
  verifyEmail: (body: { token: string }) => request<void>('POST', '/auth/verify-email', body),
  resendVerification: () => request<void>('POST', '/auth/resend-verification'),
}
