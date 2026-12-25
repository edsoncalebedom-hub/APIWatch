import { useEffect, useRef } from 'react'
import { glassEngine, type BodyKind } from './engine'

/** Registers an element with the shared engine. `surface` defaults to the zone itself. */
export function useGlassBody<Z extends HTMLElement = HTMLDivElement>(
  kind: BodyKind,
  strength?: number,
) {
  const zone = useRef<Z>(null)
  const surface = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const el = zone.current
    if (!el) return
    return glassEngine.register(el, surface.current ?? el, {
      kind,
      ...(strength === undefined ? {} : { strength }),
    })
  }, [kind, strength])

  return { zone, surface }
}
