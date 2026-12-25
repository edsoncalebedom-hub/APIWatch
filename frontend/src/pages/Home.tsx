import {
  Activity,
  ArrowRight,
  CircleCheck,
  AppWindow,
} from 'lucide-react'
import * as m from 'motion/react-m'
import type { ComponentType, ReactNode, SVGProps } from 'react'
import { FloatingElement } from '@/glass/FloatingElement'
import { LiquidGlassCard } from '@/glass/LiquidGlassCard'
import { MagneticButton } from '@/glass/MagneticButton'
import { RevealOnScroll } from '@/glass/RevealOnScroll'
import { GlassShard } from '@/landing/GlassShard'
import { HeroScene } from '@/landing/HeroScene'
import { useIntroLead } from '@/landing/intro'
import { BarsIcon, TargetIcon } from '@/landing/icons'
import { toolMarks } from '@/landing/toolMarks'
import { usePageTitle } from '@/lib/usePageTitle'

type Icon = ComponentType<SVGProps<SVGSVGElement>>

const features: Array<{ icon: Icon; title: string; text: string }> = [
  { icon: Activity, title: 'Real-Time Monitoring', text: 'Know when your APIs are available.' },
  { icon: TargetIcon, title: 'Instant Incident Detection', text: 'Detect problems before they impact users.' },
  { icon: BarsIcon, title: 'Performance Analytics', text: 'Understand latency and reliability.' },
]

const steps: Array<{ icon: Icon; label: string }> = [
  { icon: AppWindow, label: 'Connect your API' },
  { icon: TargetIcon, label: 'Monitor automatically' },
  { icon: CircleCheck, label: 'Resolve incidents faster' },
]

const ease = [0.16, 0.84, 0.28, 1] as const

function HeadlineLine({ children, order }: { children: ReactNode; order: number }) {
  const lead = useIntroLead()
  return (
    // Padding keeps descenders inside the reveal mask; the negative margin undoes it.
    <span className="-mb-[0.18em] block overflow-hidden pb-[0.18em]">
      <m.span
        className="block"
        initial={{ y: '108%' }}
        animate={{ y: 0 }}
        transition={{ duration: 0.8, delay: lead + 0.1 + order * 0.09, ease }}
      >
        {children}
      </m.span>
    </span>
  )
}

function HeroItem({ children, order, className }: { children: ReactNode; order: number; className?: string }) {
  const lead = useIntroLead()
  return (
    <m.div
      className={className}
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay: lead + 0.08 + order * 0.08, ease }}
    >
      {children}
    </m.div>
  )
}

function IconTile({ icon: Glyph, small }: { icon: Icon; small?: boolean }) {
  return (
    <span
      className={`grid shrink-0 place-items-center border border-white bg-linear-to-b from-white to-sky text-steel shadow-[0_0_0_1px_rgb(205_219_236/0.7),0_6px_12px_-4px_rgb(18_52_91/0.25)] ${
        small ? 'size-10 rounded-[0.625rem]' : 'size-12 rounded-[0.875rem]'
      }`}
      aria-hidden="true"
    >
      <Glyph className={small ? 'size-[1.375rem]' : 'size-[1.625rem]'} strokeWidth={1.7} />
    </span>
  )
}

export default function Home() {
  usePageTitle()
  return (
    <>
      <section
        id="product"
        data-spy="product"
        className="shell grid items-center gap-y-8 pt-12 lg:grid-cols-[48.5fr_51.5fr] lg:pt-14"
      >
        <div>
          <HeroItem order={0}>
            <p className="inline-flex items-center gap-2.5 rounded-full border border-[#d5e0ec] bg-white/70 px-3.5 py-1.5 text-[0.8125rem] font-medium tracking-[0.02em] text-ink/85">
              <span className="size-2 rounded-full bg-steel" aria-hidden="true" />
              API MONITORING PLATFORM
            </p>
          </HeroItem>
          <h1 className="mt-6 text-[clamp(2.25rem,9.6vw,3.35rem)] leading-[1.07] font-semibold tracking-[-0.038em] text-navy lg:text-[clamp(2.6rem,3.75vw,3.35rem)]">
            <HeadlineLine order={0}>Your APIs.</HeadlineLine>{' '}
            <HeadlineLine order={1}>Always under control.</HeadlineLine>
          </h1>
          <HeroItem order={3}>
            <p className="mt-6 max-w-[34.5rem] text-[1.0625rem] leading-[1.6] text-muted">
              Monitor uptime, detect incidents and understand API performance in real time.
              Everything your development team needs in one place.
            </p>
          </HeroItem>
          <HeroItem order={4} className="mt-7 flex flex-wrap gap-3 sm:gap-4">
            <MagneticButton to="/register" size="lg" className="w-full sm:w-auto">
              Start Monitoring
              <ArrowRight className="size-5" strokeWidth={1.8} aria-hidden="true" />
            </MagneticButton>
            <MagneticButton to="/demo" size="lg" variant="secondary" className="w-full sm:w-auto">
              Explore Platform
            </MagneticButton>
          </HeroItem>
          <HeroItem order={5} className="mt-10">
            <p className="text-sm text-muted">Built for developers. Designed for reliability.</p>
            <ul className="mt-4 flex items-center gap-6 text-[#8596ac]">
              {toolMarks.map((mark) => (
                <li key={mark.name}>
                  <svg viewBox="0 0 24 24" className="size-6 fill-current" role="img" aria-label={mark.name}>
                    <path d={mark.path} />
                  </svg>
                </li>
              ))}
            </ul>
          </HeroItem>
        </div>
        <div className="mx-auto w-full max-w-[40rem] lg:-mr-[4.4%] lg:ml-0 lg:w-auto lg:max-w-none">
          <HeroScene />
        </div>
      </section>

      <section id="features" data-spy="features" aria-labelledby="features-title" className="shell pt-20 lg:pt-14">
        <RevealOnScroll className="text-center">
          <h2 id="features-title" className="text-[clamp(1.6rem,5vw,1.95rem)] leading-tight font-semibold tracking-[-0.028em] text-balance text-navy">
            Everything you need to keep your APIs healthy.
          </h2>
          <p className="mt-3 text-[1.0625rem] text-muted">
            Powerful observability designed for modern engineering teams.
          </p>
        </RevealOnScroll>
        <ul className="mt-8 grid gap-5 lg:grid-cols-3 lg:gap-6">
          {features.map((feature, i) => (
            <RevealOnScroll as="li" key={feature.title} index={i}>
              <LiquidGlassCard className="h-full" contentClassName="flex items-center gap-4 px-5 py-6" tilt={7}>
                <IconTile icon={feature.icon} />
                <div>
                  <h3 className="text-[1.0625rem] font-semibold tracking-[-0.015em] text-navy">{feature.title}</h3>
                  <p className="mt-1 text-[0.8125rem] leading-snug text-muted">{feature.text}</p>
                </div>
              </LiquidGlassCard>
            </RevealOnScroll>
          ))}
        </ul>
      </section>

      <section id="how-it-works" data-spy="features" aria-labelledby="how-title" className="shell pt-16">
        <RevealOnScroll>
          <h2 id="how-title" className="text-center text-lg font-medium tracking-[0.03em] text-muted">
            HOW IT WORKS
          </h2>
        </RevealOnScroll>
        <ol className="mt-6 grid gap-5 lg:grid-cols-3 lg:gap-6">
          {steps.map((step, i) => (
            <RevealOnScroll as="li" key={step.label} index={i} className="flex items-center gap-4">
              <IconTile icon={step.icon} small />
              <span className="text-[1.0625rem] font-medium tracking-[-0.015em] whitespace-nowrap text-navy">
                0{i + 1} — {step.label}
              </span>
              {i < steps.length - 1 && (
                <span className="hidden flex-1 border-t-2 border-dashed border-[#d3dfec] lg:block" aria-hidden="true" />
              )}
            </RevealOnScroll>
          ))}
        </ol>
      </section>

      <section aria-labelledby="cta-title" className="shell pt-16">
        <RevealOnScroll>
          <LiquidGlassCard tone="navy" tilt={5} contentClassName="overflow-hidden rounded-[inherit]">
            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
              <div className="absolute top-[-6%] left-[58%] hidden size-10 opacity-40 sm:block">
                <FloatingElement distance={10} duration={7}>
                  <div className="h-full rounded-full bg-[radial-gradient(circle_at_35%_28%,rgb(220_235_250/0.55),rgb(157_185_216/0.15)_60%,rgb(220_235_250/0.4))]" />
                </FloatingElement>
              </div>
              <div className="absolute top-[30%] left-[65%] hidden size-11 sm:block">
                <FloatingElement distance={9} duration={6} delay={-2} rotate={5}>
                  <GlassShard shape="prism" tone="dark" />
                </FloatingElement>
              </div>
              <div className="absolute top-[-22%] left-[72%] size-18">
                <FloatingElement distance={8} duration={7.5} delay={-4} rotate={4}>
                  <GlassShard shape="quad" tone="dark" />
                </FloatingElement>
              </div>
              <div className="absolute bottom-[-30%] left-[70%] size-20">
                <FloatingElement distance={8} duration={6.5} delay={-1} rotate={-4}>
                  <GlassShard shape="quad" tone="dark" />
                </FloatingElement>
              </div>
              <div className="absolute right-[-2%] bottom-[-14%] size-20">
                <FloatingElement distance={9} duration={8} delay={-3} rotate={3}>
                  <GlassShard shape="slab" tone="dark" />
                </FloatingElement>
              </div>
            </div>
            <div className="relative flex flex-col items-start justify-between gap-6 px-6 py-8 sm:flex-row sm:items-center sm:px-7">
              <div>
                <h2 id="cta-title" className="text-[clamp(1.5rem,5vw,1.9rem)] leading-tight font-semibold tracking-[-0.028em] text-white">
                  Reliability starts with visibility.
                </h2>
                <p className="mt-2 text-base text-[#c3d4e8]">Take control of your API infrastructure today.</p>
              </div>
              <MagneticButton to="/register" variant="white" size="lg" className="w-full sm:w-auto">
                Get Started for Free
              </MagneticButton>
            </div>
          </LiquidGlassCard>
        </RevealOnScroll>
      </section>
    </>
  )
}
