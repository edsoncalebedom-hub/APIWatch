import { useScroll, useTransform } from 'motion/react'
import * as m from 'motion/react-m'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { orientationNeedsPermission, requestOrientation } from '@/glass/engine'
import { FloatingElement } from '@/glass/FloatingElement'
import { LiquidGlassCard } from '@/glass/LiquidGlassCard'
import { useGlassBody } from '@/glass/useGlassBody'
import { GlassShard } from './GlassShard'
import { useIntroLead } from './intro'

const endpoints = ['/v1/users', '/v1/auth', '/v1/payments']

interface LayerProps {
  className: string
  children: ReactNode
  order: number
  /** Distance along the viewer's axis the layer starts from. */
  from?: number
  float?: { distance: number; duration: number; delay?: number; rotate?: number }
}

function Layer({ className, children, order, from = -260, float }: LayerProps) {
  const lead = useIntroLead()
  return (
    <div className={`layer ${className}`}>
      <m.div
        className="h-full"
        initial={{ opacity: 0, z: from, y: from < 0 ? 46 : -34, rotateX: from < 0 ? 16 : -12 }}
        animate={{ opacity: 1, z: 0, y: 0, rotateX: 0 }}
        transition={{ duration: 0.95, delay: lead + 0.06 + order * 0.045, ease: [0.16, 0.84, 0.28, 1] }}
      >
        {float ? <FloatingElement {...float}>{children}</FloatingElement> : children}
      </m.div>
    </div>
  )
}

export function HeroScene() {
  const container = useRef<HTMLDivElement>(null)
  const { zone: plane } = useGlassBody('field')
  const lead = useIntroLead()
  const { scrollY } = useScroll()
  const near = useTransform(scrollY, [0, 800], [0, -54])
  const far = useTransform(scrollY, [0, 800], [0, 26])

  // Idle motion stops while the scene is scrolled away.
  useEffect(() => {
    const el = container.current
    if (!el) return
    const observer = new IntersectionObserver(([entry]) => {
      el.toggleAttribute('data-offscreen', !entry?.isIntersecting)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const draw = (extra: number) => ({ '--draw-delay': `${lead + 0.45 + extra}s` }) as CSSProperties

  return (
    <div ref={container} className="scene">
      <div
        role="img"
        aria-label="Illustration of an APIWatch dashboard with sample data: 99.98% uptime, three endpoints returning 200 OK, 100% availability and a latency chart."
      >
        <div className="scene-stage" aria-hidden="true">
          <m.div
            className="scene-glow"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 1, delay: lead }}
          />
          <div ref={plane} className="scene-plane">
            <m.div className="absolute inset-0" style={{ y: far }}>
              <Layer className="l-shard" order={7} from={260} float={{ distance: 9, duration: 7, rotate: 3 }}>
                <GlassShard shape="slab" />
              </Layer>
              <Layer className="l-window" order={0} from={-520}>
                <div className="glass-window">
                  <div className="absolute inset-x-[calc(10*var(--u))] top-[calc(7*var(--u))] flex items-center gap-[calc(8*var(--u))]">
                    <span className="window-dots">
                      <i />
                      <i />
                      <i />
                    </span>
                    <span className="text-[length:max(11px,calc(6.6*var(--u)))] leading-none font-medium text-muted">
                      Sample data
                    </span>
                  </div>
                  <div className="glass-window-inner" />
                </div>
              </Layer>
              <Layer className="l-panel" order={2} from={-380}>
                <div className="glass-panel" />
              </Layer>
              <Layer className="l-thread" order={3} from={-300}>
                <svg viewBox="0 0 125 70" className="h-full w-full overflow-visible" fill="none">
                  <path d="M6 63C24 56 34 66 54 63C88 58 92 24 122 8" stroke="#a9c8e8" strokeWidth="2.6" pathLength={1} className="draw" style={draw(0)} />
                  <path d="M6 63C24 56 34 66 54 63C88 58 92 24 122 8" stroke="#fff" strokeWidth="1.1" pathLength={1} className="draw" style={draw(0.05)} />
                </svg>
              </Layer>
              <Layer className="l-cube" order={5} from={-200}>
                <div className="cube-space">
                  <div className="spin-cube">
                    <i /><i /><i /><i /><i /><i />
                  </div>
                </div>
              </Layer>
              <Layer className="l-shard-sm" order={6} float={{ distance: 7, duration: 6, delay: -3, rotate: -4 }}>
                <GlassShard shape="quad" />
              </Layer>
            </m.div>

            <m.div className="absolute inset-0" style={{ y: near }}>
              <Layer className="l-uptime" order={2} float={{ distance: 7, duration: 6.5, delay: -1 }}>
                <LiquidGlassCard className="hero-card" contentClassName="flex items-center justify-between px-[calc(10*var(--u))]" tilt={9}>
                  <div>
                    <p className="text-[length:calc(17*var(--u))] leading-tight font-semibold tracking-[-0.03em]">99.98%</p>
                    <p className="hero-text text-muted">Uptime</p>
                  </div>
                  <svg viewBox="0 0 82 36" className="w-[calc(82*var(--u))] overflow-visible" fill="none">
                    <defs>
                      <linearGradient id="pulse-stroke" x1="0" x2="1">
                        <stop offset="0" stopColor="#3f6da6" />
                        <stop offset="0.55" stopColor="#7ba6d6" />
                        <stop offset="0.66" stopColor="#12345b" />
                        <stop offset="1" stopColor="#5c8cc2" />
                      </linearGradient>
                      <linearGradient id="pulse-fill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor="#7ba6d6" stopOpacity="0.38" />
                        <stop offset="1" stopColor="#7ba6d6" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <path d="M1 20H17C21 20 21 12.5 25 12.5S30 22.5 36 22.5C42 22.5 42 1.5 46 1.5S51 32 55 32S59 15 63 15S66 20 70 20H81V36H1Z" fill="url(#pulse-fill)" />
                    <path d="M1 20H17C21 20 21 12.5 25 12.5S30 22.5 36 22.5C42 22.5 42 1.5 46 1.5S51 32 55 32S59 15 63 15S66 20 70 20H81" stroke="url(#pulse-stroke)" strokeWidth="1.7" strokeLinecap="round" pathLength={1} className="draw" style={draw(0.1)} />
                  </svg>
                </LiquidGlassCard>
              </Layer>

              <Layer className="l-status" order={4} from={220} float={{ distance: 8, duration: 7.5, delay: -4 }}>
                <LiquidGlassCard className="hero-card" contentClassName="flex flex-col px-[calc(10*var(--u))] pt-[calc(9*var(--u))] pb-[calc(5*var(--u))]" tilt={9}>
                  <p className="hero-title mb-[calc(2*var(--u))]">API Status</p>
                  <ul className="flex flex-1 flex-col divide-y divide-[#d6e2ef]">
                    {endpoints.map((path) => (
                      <li key={path} className="hero-text flex flex-1 items-center justify-between text-ink">
                        <span>{path}</span>
                        <span className="flex items-center gap-[calc(3*var(--u))] text-ok">
                          <span className="size-[calc(4*var(--u))] rounded-full bg-[#2f9e62]" />
                          200 OK
                        </span>
                      </li>
                    ))}
                  </ul>
                </LiquidGlassCard>
              </Layer>

              <Layer className="l-ring" order={5} from={240} float={{ distance: 7, duration: 7, delay: -2 }}>
                <LiquidGlassCard className="hero-card" contentClassName="px-[calc(9*var(--u))] pt-[calc(9*var(--u))]" tilt={9}>
                  <p className="hero-title">Availability</p>
                  <div className="relative mx-auto mt-[calc(5*var(--u))] size-[calc(60*var(--u))]">
                    <svg viewBox="0 0 60 60" className="h-full w-full -rotate-90 overflow-visible" fill="none">
                      <defs>
                        <linearGradient id="ring-stroke" x1="1" y1="0" x2="0" y2="1">
                          <stop offset="0" stopColor="#7ba6d6" />
                          <stop offset="0.5" stopColor="#4d7fb9" />
                          <stop offset="1" stopColor="#3566a3" />
                        </linearGradient>
                      </defs>
                      <circle cx="30" cy="30" r="26" stroke="#dcebfa" strokeWidth="7" />
                      <circle cx="30" cy="30" r="26" stroke="url(#ring-stroke)" strokeWidth="6.4" pathLength={1.012} className="draw" style={draw(0)} />
                      <circle cx="30" cy="30" r="27.6" stroke="#fff" strokeOpacity="0.38" strokeWidth="0.9" />
                    </svg>
                    <p className="absolute inset-0 grid place-items-center text-[length:calc(12.6*var(--u))] font-semibold tracking-[-0.02em]">100%</p>
                  </div>
                </LiquidGlassCard>
              </Layer>

              <Layer className="l-latency" order={6} float={{ distance: 8, duration: 6, delay: -5 }}>
                <LiquidGlassCard className="hero-card" contentClassName="px-[calc(10*var(--u))] pt-[calc(9*var(--u))]" tilt={9}>
                  <div className="flex items-center justify-between">
                    <p className="hero-title">Latency</p>
                    <span className="window-dots">
                      <i style={{ background: '#5c86b8' }} />
                      <i style={{ background: '#86a8cf' }} />
                      <i />
                    </span>
                  </div>
                  <svg viewBox="0 0 92 42" className="mt-[calc(4*var(--u))] w-full overflow-visible" fill="none">
                    <defs>
                      <linearGradient id="latency-fill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor="#7ba6d6" stopOpacity="0.4" />
                        <stop offset="1" stopColor="#7ba6d6" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <path d="M1 32C14 36 18 19 29 19S42 30 49 30C62 30 62 9 78 9H90V42H1Z" fill="url(#latency-fill)" />
                    <path d="M1 32C14 36 18 19 29 19S42 30 49 30C62 30 62 9 78 9H90" stroke="#4574ac" strokeWidth="1.7" strokeLinecap="round" pathLength={1} className="draw" style={draw(0.2)} />
                    <circle cx="90" cy="9" r="3.4" fill="#4574ac" stroke="#fff" strokeWidth="1.3" />
                  </svg>
                </LiquidGlassCard>
              </Layer>

              <Layer className="l-orb" order={8} from={320} float={{ distance: 10, duration: 5.5 }}>
                <div className="orb" />
              </Layer>
              <Layer className="l-orb-sm" order={9} from={320} float={{ distance: 12, duration: 6.5, delay: -2 }}>
                <div className="orb" />
              </Layer>
            </m.div>
          </div>
        </div>
      </div>
      <TiltOptIn />
    </div>
  )
}

/** iOS hides device tilt behind a prompt, so it is offered rather than triggered. */
function TiltOptIn() {
  const [state, setState] = useState<'hidden' | 'offer'>(() =>
    orientationNeedsPermission() && window.matchMedia('(hover: none)').matches ? 'offer' : 'hidden',
  )
  // Browsers that already deliver tilt data (most Android ones) need no button.
  useEffect(() => {
    if (state === 'hidden') return
    const onTilt = (event: DeviceOrientationEvent) => {
      if (event.gamma !== null) setState('hidden')
    }
    window.addEventListener('deviceorientation', onTilt)
    return () => window.removeEventListener('deviceorientation', onTilt)
  }, [state])

  if (state === 'hidden') return null
  return (
    <button
      type="button"
      className="mx-auto mt-2 block min-h-11 px-4 text-sm font-medium text-steel underline-offset-4 hover:underline"
      onClick={async () => {
        await requestOrientation()
        setState('hidden')
      }}
    >
      Tilt your device to move the glass
    </button>
  )
}
