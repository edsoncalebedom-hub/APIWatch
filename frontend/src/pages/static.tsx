import { ArrowRight, Check, Code2, Layers, Rocket, Users, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { LiquidGlassCard } from '@/glass/LiquidGlassCard'
import { MagneticButton } from '@/glass/MagneticButton'
import { RevealOnScroll } from '@/glass/RevealOnScroll'
import { formatInterval } from '@/lib/format'
import { useMeta } from '@/lib/session'
import { usePageTitle } from '@/lib/usePageTitle'

function PageIntro({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="max-w-2xl pt-14 lg:pt-20">
      <h1 className="text-[clamp(2.1rem,7vw,3rem)] leading-[1.1] font-semibold tracking-[-0.035em] text-balance text-navy">
        {title}
      </h1>
      <p className="mt-5 text-[1.0625rem] leading-relaxed text-muted">{children}</p>
    </div>
  )
}

const audiences: Array<{ icon: LucideIcon; title: string; text: string; points: string[] }> = [
  {
    icon: Code2,
    title: 'Backend developers',
    text: 'Know a deploy broke an endpoint before the first support message.',
    points: ['Assert an exact status code or any 2xx', 'See the failing response code and error', 'Run a check on demand after a release'],
  },
  {
    icon: Layers,
    title: 'Full-stack developers',
    text: 'Tell a slow API apart from a slow page.',
    points: ['Average and 95th percentile response time', 'Latency limits that flag a slow endpoint', 'History at 24 hours, 7 days and 30 days'],
  },
  {
    icon: Rocket,
    title: 'Startups',
    text: 'Cover the endpoints that matter in a few minutes, with nothing to install.',
    points: ['Add a URL and checks begin', 'No agent and no code changes', 'Email when something breaks and when it recovers'],
  },
  {
    icon: Users,
    title: 'Engineering teams',
    text: 'Work from a record of what failed, when, and for how long.',
    points: ['Incidents open and close automatically', 'Acknowledge an incident to show it is being handled', 'Consecutive-failure thresholds that filter out blips'],
  },
]

export function Solutions() {
  usePageTitle('Solutions')
  return (
    <div className="shell">
      <PageIntro title="Built around how you ship APIs.">
        Whether you own one service or a dozen, the question is the same: is it up, is it fast, and
        if not, since when?
      </PageIntro>
      <ul className="mt-12 grid gap-5 md:grid-cols-2 lg:gap-6">
        {audiences.map(({ icon: Icon, ...item }, i) => (
          <RevealOnScroll as="li" key={item.title} index={i % 2}>
            <LiquidGlassCard className="h-full" contentClassName="p-6 sm:p-7" tilt={6}>
              <Icon className="size-6 text-steel" strokeWidth={1.7} aria-hidden="true" />
              <h2 className="mt-4 text-xl font-semibold tracking-[-0.02em] text-navy">{item.title}</h2>
              <p className="mt-1.5 text-muted">{item.text}</p>
              <CheckList items={item.points} />
            </LiquidGlassCard>
          </RevealOnScroll>
        ))}
      </ul>
      <div className="mt-12 flex flex-wrap gap-3">
        <MagneticButton to="/register" size="lg">
          Start Monitoring <ArrowRight className="size-5" aria-hidden="true" />
        </MagneticButton>
        <MagneticButton to="/demo" size="lg" variant="secondary">
          Explore Platform
        </MagneticButton>
      </div>
    </div>
  )
}

function CheckList({ items }: { items: string[] }) {
  return (
    <ul className="mt-5 space-y-2.5 text-[0.9375rem] text-ink">
      {items.map((item) => (
        <li key={item} className="flex gap-2.5">
          <Check className="mt-0.5 size-4.5 shrink-0 text-steel" aria-hidden="true" />
          {item}
        </li>
      ))}
    </ul>
  )
}

export function Pricing() {
  usePageTitle('Pricing')
  const { data: meta } = useMeta()
  const limits = meta
    ? [
        `Up to ${meta.max_monitors} monitors`,
        `Checks as often as every ${formatInterval(meta.min_interval_seconds)}`,
        `${meta.retention_days} days of check history`,
      ]
    : ['Uptime and response-time monitoring']
  return (
    <div className="shell">
      <PageIntro title="One plan. Free.">
        APIWatch has no paid tier and does not ask for a card. Every account gets every feature,
        within the limits below.
      </PageIntro>
      <RevealOnScroll className="mt-12 max-w-xl">
        <LiquidGlassCard contentClassName="p-7 sm:p-9" tilt={5}>
          <h2 className="text-lg font-semibold text-navy">Free</h2>
          <p className="mt-2 text-5xl font-semibold tracking-[-0.04em] text-navy">$0</p>
          <CheckList
            items={[
              ...limits,
              'Automatic incident detection and resolution',
              'Latency analytics with 95th percentile',
              'Email alerts to your verified address',
            ]}
          />
          <MagneticButton to="/register" size="lg" className="mt-8 w-full">
            Get Started for Free
          </MagneticButton>
        </LiquidGlassCard>
      </RevealOnScroll>
    </div>
  )
}

function Prose({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  usePageTitle(title)
  return (
    <div className="shell">
      <PageIntro title={title}>{intro}</PageIntro>
      <div className="prose-page max-w-2xl pb-8">{children}</div>
    </div>
  )
}

export function Docs() {
  const { data: meta } = useMeta()
  return (
    <Prose title="Documentation" intro="How APIWatch checks your endpoints, and what each number means.">
      <h2>Add a monitor</h2>
      <p>
        <Link to="/register" className="font-medium text-steel underline underline-offset-4">Create an account</Link>,
        choose <strong>Add monitor</strong> and paste a public <code>http</code> or <code>https</code> URL.
        The first check runs within seconds.
      </p>
      <h2>What a check does</h2>
      <p>
        APIWatch sends one <code>GET</code> or <code>HEAD</code> request with the user agent{' '}
        <code>APIWatch/1.0</code>, following up to five redirects. The check passes when the final
        response has the status code you expect, or any <code>2xx</code> if you leave that blank.
        Response time is measured until the final response headers arrive, redirects included.
      </p>
      <h2>Statuses</h2>
      <ul>
        <li><strong>Up</strong>: the last check passed.</li>
        <li><strong>Slow</strong>: it passed, but took longer than the latency limit you set.</li>
        <li><strong>Down</strong>: enough checks failed in a row to open an incident.</li>
        <li><strong>Paused</strong>: no checks are running.</li>
      </ul>
      <h2>Incidents and alerts</h2>
      <p>
        An incident opens after the number of consecutive failures you configure (two by default)
        and closes on the next passing check. If your address is verified and alerts are on, you get
        one email when it opens and one when it recovers.
      </p>
      <h2>How uptime is calculated</h2>
      <p>
        Uptime is the share of checks that passed in the selected period. Periods with no checks,
        such as while a monitor is paused, do not count for or against it.
      </p>
      <h2>Limits</h2>
      <p>
        {meta
          ? `Each account can have ${meta.max_monitors} monitors, checked at most every ${formatInterval(meta.min_interval_seconds)}. Check history is kept for ${meta.retention_days} days.`
          : 'Current limits are listed on the pricing page.'}
      </p>
      <h2>Addresses APIWatch will not check</h2>
      <p>
        Private, loopback, link-local and other non-public addresses are refused, including when a
        public name resolves or redirects to one. URLs containing a username or password are refused
        too, because they would be stored with the monitor.
      </p>
    </Prose>
  )
}

export function Privacy() {
  const { data: meta } = useMeta()
  return (
    <Prose title="Privacy" intro="What APIWatch stores, why, and how to remove it.">
      <h2>What is stored</h2>
      <ul>
        <li>Your name, email address and a salted Argon2 hash of your password. The password itself is never stored.</li>
        <li>The monitors you create, the results of their checks, and incidents.</li>
        <li>Your active sessions, as hashed tokens with an expiry date.</li>
        <li>A record of emails sent to you.</li>
      </ul>
      <h2>Cookies</h2>
      <p>One cookie, which keeps you signed in. There is no analytics or advertising tracking.</p>
      <h2>Response content</h2>
      <p>APIWatch records status codes, timing and connection errors. It does not store response bodies.</p>
      <h2>How long it is kept</h2>
      <p>
        {meta ? `Check results are deleted after ${meta.retention_days} days. ` : ''}Deleting a monitor
        deletes its history. Deleting your account from Settings removes everything above
        immediately.
      </p>
    </Prose>
  )
}

export function Terms() {
  return (
    <Prose title="Terms" intro="The short version of using APIWatch fairly.">
      <h2>Monitor what you are allowed to monitor</h2>
      <p>
        Add only endpoints you own or have permission to check. Do not use APIWatch to probe,
        overload or gain access to someone else’s systems.
      </p>
      <h2>Your account</h2>
      <p>Keep your password private. You are responsible for the monitors created in your account.</p>
      <h2>Availability</h2>
      <p>
        APIWatch is provided as is, without a guarantee that every outage will be detected or every
        alert delivered. Do not rely on it as the only safeguard for a system where failure could
        cause harm.
      </p>
      <h2>Ending use</h2>
      <p>You can delete your account at any time in Settings. Accounts that break these terms may be closed.</p>
    </Prose>
  )
}

export function NotFound() {
  usePageTitle('Page not found')
  return (
    <div className="shell">
      <PageIntro title="This page does not exist.">
        The address may be mistyped, or the page may have moved.
      </PageIntro>
      <MagneticButton to="/" className="mt-8">Back to the homepage</MagneticButton>
    </div>
  )
}
