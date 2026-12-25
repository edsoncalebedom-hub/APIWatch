import { useEffect, useRef, useState } from 'react'
import * as m from 'motion/react-m'
import { Logo } from '@/components/Logo'
import { INTRO_LEAD } from './intro'

type Phase = 'appear' | 'handover' | 'done'
const glide = [0.65, 0, 0.2, 1] as const

/**
 * Opening sequence. The page underneath is mounted and usable from the first
 * frame: this layer ignores pointer events, is hidden from assistive technology,
 * and is dropped the moment the visitor scrolls, taps or types.
 */
export function IntroOverlay() {
  const [phase, setPhase] = useState<Phase>('appear')
  const [flight, setFlight] = useState({ x: 0, y: -240, scale: 0.6 })
  const logo = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handover = setTimeout(() => {
      const from = logo.current?.getBoundingClientRect()
      const to = document.querySelector('[data-nav-logo]')?.getBoundingClientRect()
      if (from && to) {
        setFlight({
          x: to.left + to.width / 2 - (from.left + from.width / 2),
          y: to.top + to.height / 2 - (from.top + from.height / 2),
          scale: to.width / from.width,
        })
      }
      setPhase('handover')
    }, INTRO_LEAD * 1000)
    const finish = () => setPhase('done')
    const done = setTimeout(finish, INTRO_LEAD * 1000 + 720)
    const events = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const
    for (const name of events) window.addEventListener(name, finish, { passive: true, once: true })
    return () => {
      clearTimeout(handover)
      clearTimeout(done)
      for (const name of events) window.removeEventListener(name, finish)
    }
  }, [])

  if (phase === 'done') return null
  const leaving = phase === 'handover'

  return (
    <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center overflow-hidden" aria-hidden="true">
      <m.div
        className="absolute inset-0 bg-white"
        initial={{ opacity: 1 }}
        animate={{ opacity: leaving ? 0 : 1 }}
        transition={{ duration: 0.55, ease: 'easeOut' }}
      />
      <m.div
        className="absolute size-[34rem] rounded-full bg-[radial-gradient(circle,rgb(63_109_166/0.32),rgb(205_226_248/0.45)_38%,transparent_68%)]"
        initial={{ opacity: 0, scale: 0.5, x: -90 }}
        animate={leaving ? { opacity: 0, scale: 1.7, x: 60 } : { opacity: 1, scale: 1, x: 0 }}
        transition={{ duration: leaving ? 0.6 : 0.5, delay: leaving ? 0 : 0.12, ease: 'easeOut' }}
      />
      <m.div
        ref={logo}
        // Positioned so it stays above the panes once its animation layer is dropped.
        className="relative"
        initial={{ opacity: 0, scale: 0.94 }}
        animate={leaving ? { ...flight, opacity: 1 } : { opacity: 1, scale: 1 }}
        transition={leaving ? { duration: 0.68, ease: glide } : { duration: 0.42, ease: 'easeOut' }}
      >
        <Logo size="lg" />
      </m.div>
    </div>
  )
}
