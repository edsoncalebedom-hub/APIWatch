import { Outlet, ScrollRestoration, useRouteError, type RouteObject } from 'react-router'
import { MarketingLayout } from './components/MarketingLayout'
import { ErrorState, Spinner } from './components/ui'
import Home from './pages/Home'

const staticPages = () => import('./pages/static')
const authPages = () => import('./pages/auth')
const overview = async () => ({ Component: (await import('./app/Overview')).default })
const monitors = async () => ({ Component: (await import('./app/Monitors')).default })
const monitorDetail = async () => ({ Component: (await import('./app/MonitorDetail')).default })
const incidents = async () => ({ Component: (await import('./app/Incidents')).default })

function Root() {
  return (
    <>
      <Outlet />
      <ScrollRestoration />
    </>
  )
}

/** Shown if a page crashes, or if its code cannot be downloaded (typically just after a deploy). */
function RouteError() {
  const error = useRouteError()
  console.error(error)
  return (
    <div className="grid min-h-dvh place-items-center">
      <ErrorState error={new Error('This page could not be loaded.')} onRetry={() => window.location.reload()} />
    </div>
  )
}

export const routes: RouteObject[] = [
  {
    Component: Root,
    ErrorBoundary: RouteError,
    HydrateFallback: () => <Spinner />,
    children: [
      {
        Component: MarketingLayout,
        children: [
          { index: true, Component: Home },
          { path: 'solutions', lazy: async () => ({ Component: (await staticPages()).Solutions }) },
          { path: 'pricing', lazy: async () => ({ Component: (await staticPages()).Pricing }) },
          { path: 'docs', lazy: async () => ({ Component: (await staticPages()).Docs }) },
          { path: 'privacy', lazy: async () => ({ Component: (await staticPages()).Privacy }) },
          { path: 'terms', lazy: async () => ({ Component: (await staticPages()).Terms }) },
          { path: 'login', lazy: async () => ({ Component: (await authPages()).Login }) },
          { path: 'register', lazy: async () => ({ Component: (await authPages()).Register }) },
          { path: 'forgot-password', lazy: async () => ({ Component: (await authPages()).ForgotPassword }) },
          { path: 'reset-password', lazy: async () => ({ Component: (await authPages()).ResetPassword }) },
          { path: 'verify-email', lazy: async () => ({ Component: (await authPages()).VerifyEmail }) },
          { path: '*', lazy: async () => ({ Component: (await staticPages()).NotFound }) },
        ],
      },
      {
        path: 'app',
        lazy: async () => ({ Component: (await import('./app/AppShell')).LiveApp }),
        children: [
          { index: true, lazy: overview },
          { path: 'monitors', lazy: monitors },
          { path: 'monitors/new', lazy: async () => ({ Component: (await import('./app/MonitorForm')).NewMonitor }) },
          { path: 'monitors/:id', lazy: monitorDetail },
          { path: 'monitors/:id/edit', lazy: async () => ({ Component: (await import('./app/MonitorForm')).EditMonitor }) },
          { path: 'incidents', lazy: incidents },
          { path: 'settings', lazy: async () => ({ Component: (await import('./app/SettingsPage')).default }) },
        ],
      },
      {
        path: 'demo',
        lazy: async () => ({ Component: (await import('./app/AppShell')).DemoApp }),
        children: [
          { index: true, lazy: overview },
          { path: 'monitors', lazy: monitors },
          { path: 'monitors/:id', lazy: monitorDetail },
          { path: 'incidents', lazy: incidents },
        ],
      },
    ],
  },
]
