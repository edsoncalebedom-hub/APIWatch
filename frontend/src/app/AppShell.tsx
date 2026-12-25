import { Activity, LayoutDashboard, LogOut, Settings, Siren } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { LogoMark } from '@/components/Logo'
import { SkipLink } from '@/components/MarketingLayout'
import { ErrorState, Spinner } from '@/components/ui'
import { InteractiveGlow } from '@/glass/InteractiveGlow'
import { MagneticButton } from '@/glass/MagneticButton'
import { accountApi, liveApi } from '@/lib/api'
import { cn } from '@/lib/cn'
import { useSession, useSetSession } from '@/lib/session'
import { createDemoApi } from './demo'
import { MonitoringProvider, useMonitoring } from './monitoring'

/** Everything under /app: signed-in visitors only. The API enforces this independently. */
export function LiveApp() {
  const { user, isPending, error, refetch } = useSession()
  const { pathname } = useLocation()
  if (isPending) return <Spinner label="Opening your workspace" />
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(pathname)}`} replace />
  return (
    <MonitoringProvider api={liveApi} base="/app">
      <Shell />
    </MonitoringProvider>
  )
}

export function DemoApp() {
  const api = useMemo(() => createDemoApi(), [])
  return (
    <MonitoringProvider api={api} base="/demo">
      <Shell />
    </MonitoringProvider>
  )
}

function Shell() {
  const { api, base } = useMonitoring()
  const demo = api.mode === 'demo'
  const tabs = [
    { to: base, end: true, label: 'Overview', icon: LayoutDashboard },
    { to: `${base}/monitors`, label: 'Monitors', icon: Activity },
    { to: `${base}/incidents`, label: 'Incidents', icon: Siren },
    ...(demo ? [] : [{ to: `${base}/settings`, label: 'Settings', icon: Settings }]),
  ]
  return (
    <>
      <SkipLink />
      <InteractiveGlow />
      {demo && (
        <aside aria-label="Demo notice" className="bg-navy text-white">
          <div className="shell flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2.5 text-sm">
            <p>
              <strong className="font-semibold">Demo with sample data.</strong> These monitors and
              numbers are generated, not real checks.
            </p>
            <Link to="/register" className="font-medium underline underline-offset-4">
              Monitor your own APIs
            </Link>
          </div>
        </aside>
      )}
      <header className="sticky top-0 z-30 border-b border-[#dbe5f0]">
        {/* Blur sits on a sibling: on the header itself it would become the containing
            block of the fixed tab bar and pull it up from the bottom of the screen. */}
        <div className="absolute inset-0 -z-10 bg-white/80 backdrop-blur-xl" aria-hidden="true" />
        <div className="shell flex h-16 items-center justify-between gap-3">
          <Link to="/" aria-label="APIWatch home" className="flex shrink-0 items-center gap-2 rounded-lg">
            <LogoMark className="size-8" />
            <span className="hidden text-lg font-semibold tracking-[-0.025em] text-navy md:block">APIWatch</span>
          </Link>
          <nav aria-label="Workspace" className="fixed inset-x-0 bottom-0 z-30 border-t border-[#dbe5f0] bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl sm:static sm:border-0 sm:bg-transparent sm:pb-0 sm:backdrop-blur-none">
            <ul className="flex sm:gap-1">
              {tabs.map(({ to, end, label, icon: Icon }) => (
                <li key={to} className="flex-1">
                  <NavLink
                    to={to}
                    end={end ?? false}
                    className={({ isActive }) =>
                      cn(
                        'flex min-h-14 flex-col items-center justify-center gap-1 px-3 text-xs sm:min-h-10 sm:flex-row sm:gap-2 sm:rounded-lg sm:text-[0.9375rem]',
                        isActive ? 'font-medium text-navy sm:bg-sky/80' : 'text-muted hover:text-navy',
                      )
                    }
                  >
                    <Icon className="size-5 sm:size-4.5" strokeWidth={1.8} aria-hidden="true" />
                    {label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          {demo ? (
            <MagneticButton to="/register" size="sm">Get Started</MagneticButton>
          ) : (
            <SignOut />
          )}
        </div>
      </header>
      <main id="main" tabIndex={-1} className="shell pt-8 pb-28 outline-none sm:pb-16">
        <Outlet />
      </main>
    </>
  )
}

function SignOut() {
  const { user } = useSession()
  const setSession = useSetSession()
  const navigate = useNavigate()
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="hidden max-w-40 truncate text-sm text-muted lg:block">{user?.name}</span>
      <button
        type="button"
        disabled={state === 'busy'}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2.5 text-sm text-ink hover:text-steel"
        onClick={async () => {
          setState('busy')
          try {
            await accountApi.logout()
          } catch {
            // Still signed in on the server; saying otherwise would be unsafe.
            setState('failed')
            return
          }
          // Leave first, so the route guard does not bounce through /login.
          await navigate('/')
          setSession(null)
        }}
      >
        <LogOut className="size-4.5" strokeWidth={1.8} aria-hidden="true" />
        {state === 'failed' ? 'Try again' : 'Sign out'}
      </button>
    </div>
  )
}
