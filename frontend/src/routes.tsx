import { Outlet, ScrollRestoration, type RouteObject } from 'react-router'
import { MarketingLayout } from './components/MarketingLayout'
import Home from './pages/Home'
import { Docs, NotFound, Pricing, Privacy, Solutions, Terms } from './pages/static'

export const routes: RouteObject[] = [
  {
    element: (<><Outlet /><ScrollRestoration /></>),
    children: [
      { element: <MarketingLayout />, children: [
        { index: true, element: <Home /> },
        { path: 'solutions', element: <Solutions /> },
        { path: 'pricing', element: <Pricing /> },
        { path: 'docs', element: <Docs /> },
        { path: 'privacy', element: <Privacy /> },
        { path: 'terms', element: <Terms /> },
        { path: '*', element: <NotFound /> },
      ] },
    ],
  },
]
