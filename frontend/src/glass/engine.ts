/**
 * Liquid Glass interaction engine.
 *
 * One set of document listeners and one requestAnimationFrame loop drive every
 * interactive surface. Components register an element; the engine resolves which
 * bodies are under the pointer by walking up from the event target, integrates
 * damped springs towards their targets, and writes CSS custom properties. The
 * loop stops as soon as everything is at rest.
 */

export type BodyKind =
  /** Tilting glass pane. */
  | 'glass'
  /** Button that leans towards the pointer. */
  | 'magnetic'
  /** Receives the page-wide pointer (or device tilt) vector as --px / --py in -1..1. */
  | 'field'
  /** Receives the pointer position in viewport pixels as --gx / --gy. */
  | 'glow'

export interface BodyOptions {
  kind: BodyKind
  /** Maximum tilt in degrees (glass) or travel in pixels (magnetic). */
  strength?: number
  stiffness?: number
  damping?: number
}

export class Spring {
  velocity = 0
  target: number

  constructor(public value: number) {
    this.target = value
  }

  /** Semi-implicit Euler. Returns true while still moving. */
  step(dt: number, stiffness: number, damping: number, epsilon: number): boolean {
    this.velocity += ((this.target - this.value) * stiffness - this.velocity * damping) * dt
    this.value += this.velocity * dt
    if (
      Math.abs(this.target - this.value) < epsilon &&
      Math.abs(this.velocity) < epsilon * 10
    ) {
      this.value = this.target
      this.velocity = 0
      return false
    }
    return true
  }
}

const VARS: Record<BodyKind, readonly string[]> = {
  glass: ['--rx', '--ry', '--lift', '--lx', '--ly', '--glow'],
  magnetic: ['--mx', '--my', '--lift', '--lx', '--ly'],
  field: ['--px', '--py'],
  glow: ['--gx', '--gy', '--glow'],
}

const REST: Partial<Record<string, number>> = { '--lx': 0.25 }
const MAGNETIC_REST: Partial<Record<string, number>> = { '--lx': 0.5, '--ly': 0.5 }

const DEFAULTS: Record<BodyKind, Required<Omit<BodyOptions, 'kind'>>> = {
  glass: { strength: 6, stiffness: 150, damping: 17 },
  magnetic: { strength: 6, stiffness: 190, damping: 17 },
  field: { strength: 1, stiffness: 42, damping: 12 },
  glow: { strength: 1, stiffness: 36, damping: 12 },
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

class Body {
  readonly springs = new Map<string, Spring>()
  readonly options: Required<BodyOptions>
  rect: DOMRect | null = null
  awake = false

  constructor(
    readonly zone: HTMLElement,
    readonly surface: HTMLElement,
    options: BodyOptions,
  ) {
    this.options = { ...DEFAULTS[options.kind], ...options }
    const rest = options.kind === 'magnetic' ? MAGNETIC_REST : REST
    for (const name of VARS[options.kind]) this.springs.set(name, new Spring(rest[name] ?? 0))
  }

  aim(name: string, value: number) {
    const spring = this.springs.get(name)
    if (spring) spring.target = value
  }

  jump(name: string, value: number) {
    const spring = this.springs.get(name)
    if (!spring) return
    spring.value = spring.target = value
    spring.velocity = 0
  }

  write() {
    for (const [name, spring] of this.springs) {
      this.surface.style.setProperty(name, spring.value.toFixed(3))
    }
  }

  clear() {
    for (const name of this.springs.keys()) this.surface.style.removeProperty(name)
    this.zone.removeAttribute('data-lg-active')
  }
}

export class GlassEngine {
  private readonly bodies = new Map<Element, Body>()
  private hovered = new Set<Body>()
  private frame = 0
  private lastTime = 0
  private listening = false
  private reduced = false
  private motionQuery: MediaQueryList | null = null
  private orientationBase: { beta: number; gamma: number } | null = null
  private sawMouse = false

  register(zone: HTMLElement, surface: HTMLElement, options: BodyOptions): () => void {
    const body = new Body(zone, surface, options)
    this.bodies.set(zone, body)
    this.listen()
    return () => {
      this.bodies.delete(zone)
      this.hovered.delete(body)
      body.clear()
      if (this.bodies.size === 0) this.unlisten()
    }
  }

  /** Whether a frame is currently scheduled. */
  get running() {
    return this.frame !== 0
  }

  private listen() {
    if (this.listening) return
    this.listening = true
    this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    this.reduced = this.motionQuery.matches
    this.motionQuery.addEventListener('change', this.onMotionPreference)
    const passive = { passive: true } as const
    document.addEventListener('pointermove', this.onPointerMove, passive)
    document.addEventListener('pointerdown', this.onPointerDown, passive)
    document.addEventListener('pointerup', this.onPointerEnd, passive)
    document.addEventListener('pointercancel', this.onPointerEnd, passive)
    document.documentElement.addEventListener('pointerleave', this.onPointerLeave, passive)
    window.addEventListener('scroll', this.invalidateRects, { passive: true, capture: true })
    window.addEventListener('resize', this.invalidateRects, passive)
    window.addEventListener('deviceorientation', this.onOrientation, passive)
  }

  private unlisten() {
    if (!this.listening) return
    this.listening = false
    this.motionQuery?.removeEventListener('change', this.onMotionPreference)
    document.removeEventListener('pointermove', this.onPointerMove)
    document.removeEventListener('pointerdown', this.onPointerDown)
    document.removeEventListener('pointerup', this.onPointerEnd)
    document.removeEventListener('pointercancel', this.onPointerEnd)
    document.documentElement.removeEventListener('pointerleave', this.onPointerLeave)
    window.removeEventListener('scroll', this.invalidateRects, { capture: true })
    window.removeEventListener('resize', this.invalidateRects)
    window.removeEventListener('deviceorientation', this.onOrientation)
    cancelAnimationFrame(this.frame)
    this.frame = 0
    this.orientationBase = null
  }

  private onMotionPreference = (event: MediaQueryListEvent) => {
    this.reduced = event.matches
    if (!this.reduced) return
    cancelAnimationFrame(this.frame)
    this.frame = 0
    this.hovered.clear()
    for (const body of this.bodies.values()) body.clear()
  }

  private invalidateRects = () => {
    for (const body of this.hovered) body.rect = null
  }

  private onPointerMove = (event: PointerEvent) => {
    if (this.reduced) return
    const touch = event.pointerType === 'touch'
    if (!touch) this.sawMouse = true
    this.track(event.target, event.clientX, event.clientY)
    this.moveField(event.clientX, event.clientY)
  }

  private onPointerDown = (event: PointerEvent) => {
    if (this.reduced || event.pointerType !== 'touch') return
    this.track(event.target, event.clientX, event.clientY)
    for (const body of this.hovered) {
      if (body.options.kind === 'glass') this.ripple(body, event.clientX, event.clientY)
    }
  }

  // The browser fires pointercancel when it takes a touch over for scrolling, so
  // surfaces relax immediately and native scrolling is never held back.
  private onPointerEnd = (event: PointerEvent) => {
    if (event.pointerType === 'touch') this.release()
  }

  private onPointerLeave = () => {
    this.release()
    for (const body of this.bodies.values()) {
      if (body.options.kind === 'field') {
        body.aim('--px', 0)
        body.aim('--py', 0)
        this.wake(body)
      } else if (body.options.kind === 'glow') {
        body.aim('--glow', 0)
        this.wake(body)
      }
    }
  }

  private onOrientation = (event: DeviceOrientationEvent) => {
    if (this.reduced || this.sawMouse || event.beta === null || event.gamma === null) return
    this.orientationBase ??= { beta: event.beta, gamma: event.gamma }
    const x = clamp((event.gamma - this.orientationBase.gamma) / 22, -1, 1)
    const y = clamp((event.beta - this.orientationBase.beta) / 22, -1, 1)
    for (const body of this.bodies.values()) {
      if (body.options.kind !== 'field') continue
      body.aim('--px', x)
      body.aim('--py', y)
      this.wake(body)
    }
  }

  private moveField(clientX: number, clientY: number) {
    const x = clamp((clientX / window.innerWidth) * 2 - 1, -1, 1)
    const y = clamp((clientY / window.innerHeight) * 2 - 1, -1, 1)
    for (const body of this.bodies.values()) {
      if (body.options.kind === 'field') {
        body.aim('--px', x)
        body.aim('--py', y)
      } else if (body.options.kind === 'glow') {
        if (body.springs.get('--glow')!.value < 0.01) {
          body.jump('--gx', clientX)
          body.jump('--gy', clientY)
        }
        body.aim('--gx', clientX)
        body.aim('--gy', clientY)
        body.aim('--glow', 1)
      } else continue
      this.wake(body)
    }
  }

  private track(target: EventTarget | null, clientX: number, clientY: number) {
    const next = new Set<Body>()
    let node = target instanceof Element ? target : null
    while (node) {
      const body = this.bodies.get(node)
      if (body && (body.options.kind === 'glass' || body.options.kind === 'magnetic')) next.add(body)
      node = node.parentElement
    }
    for (const body of this.hovered) if (!next.has(body)) this.relax(body)
    this.hovered = next

    for (const body of next) {
      // Measure the untransformed hit zone, once per hover, never per frame.
      body.rect ??= body.zone.getBoundingClientRect()
      const { left, top, width, height } = body.rect
      if (width === 0 || height === 0) continue
      const x = clamp((clientX - left) / width, 0, 1)
      const y = clamp((clientY - top) / height, 0, 1)
      const { strength, kind } = body.options
      if (kind === 'glass') {
        // Wide panes would swing far at the edges, so tilt eases off with size.
        body.aim('--ry', (x - 0.5) * 2 * strength * clamp(320 / width, 0.2, 1))
        body.aim('--rx', (0.5 - y) * 2 * strength * clamp(320 / height, 0.2, 1))
        body.aim('--glow', 1)
      } else {
        body.aim('--mx', (x - 0.5) * 2 * strength)
        body.aim('--my', (y - 0.5) * 2 * strength * 0.7)
      }
      body.aim('--lift', 1)
      body.aim('--lx', x)
      body.aim('--ly', y)
      body.zone.setAttribute('data-lg-active', '')
      this.wake(body)
    }
  }

  private relax(body: Body) {
    for (const name of ['--rx', '--ry', '--mx', '--my', '--lift', '--glow']) body.aim(name, 0)
    body.rect = null
    this.wake(body)
  }

  private release() {
    for (const body of this.hovered) this.relax(body)
    this.hovered.clear()
  }

  private ripple(body: Body, clientX: number, clientY: number) {
    const ripple = body.surface.querySelector<HTMLElement>(':scope > .lg-light > .lg-ripple')
    const rect = body.rect
    if (!ripple || !rect || typeof ripple.animate !== 'function') return
    ripple.style.setProperty('--tx', String((clientX - rect.left) / rect.width))
    ripple.style.setProperty('--ty', String((clientY - rect.top) / rect.height))
    ripple.animate(
      [
        { transform: 'scale(0.1)', opacity: 0.9 },
        { transform: 'scale(2.6)', opacity: 0 },
      ],
      { duration: 850, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' },
    )
  }

  private wake(body: Body) {
    body.awake = true
    if (this.frame) return
    this.lastTime = performance.now()
    this.frame = requestAnimationFrame(this.tick)
  }

  private tick = (now: number) => {
    // Clamp so a background tab or a long task cannot blow the integration up.
    const dt = clamp((now - this.lastTime) / 1000, 0.001, 1 / 30)
    this.lastTime = now
    let active = false
    for (const body of this.bodies.values()) {
      if (!body.awake) continue
      const { stiffness, damping } = body.options
      let moving = false
      for (const [name, spring] of body.springs) {
        const epsilon = name === '--gx' || name === '--gy' ? 0.3 : 0.002
        if (spring.step(dt, stiffness, damping, epsilon)) moving = true
      }
      body.write()
      body.awake = moving
      if (moving) active = true
      else if (!this.hovered.has(body)) body.zone.removeAttribute('data-lg-active')
    }
    this.frame = active ? requestAnimationFrame(this.tick) : 0
  }
}

export const glassEngine = new GlassEngine()

type OrientationCtor = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<PermissionState>
}

/** iOS only exposes tilt after a permission prompt, which must follow a tap. */
export function orientationNeedsPermission(): boolean {
  return (
    typeof DeviceOrientationEvent !== 'undefined' &&
    typeof (DeviceOrientationEvent as OrientationCtor).requestPermission === 'function'
  )
}

export async function requestOrientation(): Promise<boolean> {
  try {
    return (await (DeviceOrientationEvent as OrientationCtor).requestPermission?.()) === 'granted'
  } catch {
    return false
  }
}
