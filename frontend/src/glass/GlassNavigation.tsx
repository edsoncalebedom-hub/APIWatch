import { Menu, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import * as m from 'motion/react-m'
import { Link, useLocation } from 'react-router'
import { Logo } from '@/components/Logo'
import { useSession } from '@/lib/session'
import { useIntroLead } from '@/landing/intro'
import { useActiveSection } from '@/landing/useActiveSection'
import { cn } from '@/lib/cn'
import { LiquidGlassCard } from './LiquidGlassCard'
import { MagneticButton } from './MagneticButton'

const links = [
  { label: 'Product', to: '/#product', section: 'product' },
  { label: 'Features', to: '/#features', section: 'features' },
  { label: 'Solutions', to: '/solutions' },
  { label: 'Pricing', to: '/pricing' },
]

export function GlassNavigation() {
  const { pathname } = useLocation()
  const section = useActiveSection(pathname === '/')
  const { user } = useSession()
  const lead = useIntroLead()
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const toggle = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      toggle.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  const isActive = (link: (typeof links)[number]) =>
    link.section ? pathname === '/' && section === link.section : pathname === link.to

  const enter = (order: number) => ({
    initial: { opacity: 0, y: -10 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.5, delay: lead + 0.12 + order * 0.055, ease: [0.2, 0.7, 0.2, 1] as const },
  })

  return (
    <header className="sticky top-0 z-40 pt-3 sm:pt-5">
      <div className="shell">
        <LiquidGlassCard tilt={2.5} className="[--lg-blur:22px] [--lg-radius:1.25rem]">
          <nav aria-label="Main" className="px-4 sm:px-5">
            <div className="flex h-16 items-center justify-between gap-4 lg:h-[4.5rem]">
              <m.div
                data-nav-logo=""
                className="shrink-0"
                initial={{ opacity: lead ? 0 : 1 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.12, delay: lead ? lead + 0.62 : 0 }}
              >
                <Link to="/" aria-label="APIWatch home" className="flex rounded-lg">
                  <Logo />
                </Link>
              </m.div>

              <ul className="hidden items-center gap-1 lg:flex">
                {links.map((link, i) => (
                  <m.li key={link.label} {...enter(i)}>
                    <Link
                      to={link.to}
                      aria-current={isActive(link) ? (link.section ? 'location' : 'page') : undefined}
                      className={cn(
                        'relative block rounded-lg px-4 py-2.5 text-[0.9875rem] transition-colors hover:text-navy',
                        'after:absolute after:inset-x-4 after:bottom-1 after:h-0.5 after:origin-left after:rounded-full after:bg-steel after:transition-transform after:duration-300',
                        isActive(link) ? 'text-navy after:scale-x-100' : 'text-ink/85 after:scale-x-0',
                      )}
                    >
                      {link.label}
                    </Link>
                  </m.li>
                ))}
              </ul>

              <m.div className="flex items-center gap-1.5 sm:gap-3" {...enter(4)}>
                {user ? (
                  <MagneticButton to="/app" size="sm">
                    Dashboard
                  </MagneticButton>
                ) : (
                  <>
                    <Link
                      to="/login"
                      className="hidden rounded-lg px-3 py-2.5 text-[0.9375rem] text-ink hover:text-steel sm:block"
                    >
                      Sign In
                    </Link>
                    <MagneticButton to="/register" size="sm" className="max-[359px]:hidden">
                      Get Started
                    </MagneticButton>
                  </>
                )}
                <button
                  ref={toggle}
                  type="button"
                  className="grid size-11 place-items-center rounded-lg text-navy lg:hidden"
                  aria-expanded={open}
                  aria-controls={menuId}
                  aria-label={open ? 'Close menu' : 'Open menu'}
                  onClick={() => setOpen((value) => !value)}
                >
                  {open ? <X className="size-5" /> : <Menu className="size-5" />}
                </button>
              </m.div>
            </div>

            <div
              id={menuId}
              className={cn(
                'grid transition-[grid-template-rows,visibility] duration-300 lg:hidden',
                open ? 'visible grid-rows-[1fr]' : 'invisible grid-rows-[0fr]',
              )}
            >
              <ul className="overflow-hidden">
                {[...links, ...(user ? [] : [{ label: 'Sign In', to: '/login' }, { label: 'Get Started', to: '/register' }])].map((link) => (
                  <li
                    key={link.label}
                    // The bar already shows this button except on the narrowest phones.
                    className={cn('border-t border-line last:mb-2', link.to === '/register' && 'min-[360px]:hidden')}
                  >
                    <Link
                      to={link.to}
                      onClick={() => setOpen(false)}
                      className="block px-1 py-3.5 text-base text-ink"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </nav>
        </LiquidGlassCard>
      </div>
    </header>
  )
}
