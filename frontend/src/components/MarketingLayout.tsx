import { Outlet, useLocation } from 'react-router'
import { Link } from 'react-router'
import { Logo } from '@/components/Logo'
import { GlassNavigation } from '@/glass/GlassNavigation'
import { InteractiveGlow } from '@/glass/InteractiveGlow'
import { IntroContext, INTRO_LEAD, useIntroDecision } from '@/landing/intro'
import { IntroOverlay } from '@/landing/IntroOverlay'

const REPOSITORY = 'https://github.com/edsoncalebedom-hub/APIWatch'

export function SkipLink() {
  return (
    <a
      href="#main"
      className="fixed top-3 left-3 z-[60] -translate-y-24 rounded-lg bg-navy px-4 py-3 text-sm font-medium text-white focus:translate-y-0"
    >
      Skip to content
    </a>
  )
}

export function MarketingLayout() {
  const { pathname } = useLocation()
  const firstVisit = useIntroDecision()
  const intro = firstVisit && pathname === '/'
  return (
    <IntroContext value={intro ? INTRO_LEAD : 0}>
      <SkipLink />
      <InteractiveGlow />
      {intro && <IntroOverlay />}
      <div className="flex min-h-dvh flex-col">
        <GlassNavigation />
        <main id="main" tabIndex={-1} className="flex-1 outline-none">
          <Outlet />
        </main>
        <Footer />
      </div>
    </IntroContext>
  )
}

function Footer() {
  const link = 'block rounded py-2 hover:text-navy'
  return (
    <footer className="shell mt-10 pb-6">
      <div className="flex flex-col items-start justify-between gap-4 border-t border-[#dbe4ee] pt-5 text-sm text-muted md:flex-row md:items-center">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Logo size="sm" />
          <p>© {new Date().getFullYear()} APIWatch. All rights reserved.</p>
        </div>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-6">
            <li><Link className={link} to="/#product">Product</Link></li>
            <li><Link className={link} to="/docs">Documentation</Link></li>
            <li><a className={link} href={REPOSITORY} rel="noreferrer">GitHub</a></li>
            <li><Link className={link} to="/privacy">Privacy</Link></li>
            <li><Link className={link} to="/terms">Terms</Link></li>
          </ul>
        </nav>
      </div>
    </footer>
  )
}
