import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GlassEngine, Spring } from './engine'

function pointer(type: string, target: Element, x: number, y: number, pointerType = 'mouse') {
  const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })
  Object.defineProperty(event, 'pointerType', { value: pointerType })
  target.dispatchEvent(event)
}

function setup(reduced = false) {
  vi.stubGlobal('matchMedia', () => ({
    matches: reduced,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  const zone = document.createElement('div')
  const surface = document.createElement('div')
  zone.append(surface)
  document.body.append(zone)
  zone.getBoundingClientRect = () => new DOMRect(0, 0, 200, 100)
  const engine = new GlassEngine()
  const unregister = engine.register(zone, surface, { kind: 'glass', strength: 6 })
  return { engine, zone, surface, unregister }
}

const settle = () => vi.advanceTimersByTime(4000)
const read = (el: HTMLElement, name: string) => Number(el.style.getPropertyValue(name))

describe('Spring', () => {
  it('converges on its target and reports rest', () => {
    const spring = new Spring(0)
    spring.target = 1
    let steps = 0
    while (spring.step(1 / 60, 150, 17, 0.002) && steps < 600) steps++
    expect(spring.value).toBe(1)
    expect(steps).toBeLessThan(120)
  })
})

describe('GlassEngine', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    document.body.replaceChildren()
  })

  it('tilts towards the pointer, then stops the loop at rest', () => {
    const { engine, surface } = setup()
    pointer('pointermove', surface, 200, 0)
    expect(engine.running).toBe(true)
    settle()
    expect(read(surface, '--ry')).toBeCloseTo(6)
    expect(read(surface, '--rx')).toBeCloseTo(6)
    expect(read(surface, '--lift')).toBe(1)
    expect(engine.running).toBe(false)
  })

  it('returns to rest when the pointer moves elsewhere', () => {
    const { surface } = setup()
    pointer('pointermove', surface, 200, 0)
    settle()
    pointer('pointermove', document.body, 500, 500)
    settle()
    expect(read(surface, '--ry')).toBe(0)
    expect(read(surface, '--lift')).toBe(0)
  })

  it('releases a touch when the browser takes over for scrolling', () => {
    const { surface } = setup()
    pointer('pointerdown', surface, 10, 10, 'touch')
    settle()
    expect(read(surface, '--lift')).toBe(1)
    pointer('pointercancel', surface, 10, 60, 'touch')
    settle()
    expect(read(surface, '--lift')).toBe(0)
  })

  it('does nothing under reduced motion', () => {
    const { engine, surface } = setup(true)
    pointer('pointermove', surface, 200, 0)
    expect(engine.running).toBe(false)
    expect(surface.getAttribute('style')).toBeNull()
  })

  it('removes document listeners with the last body', () => {
    const { engine, surface, unregister } = setup()
    unregister()
    pointer('pointermove', surface, 200, 0)
    expect(engine.running).toBe(false)
  })
})
