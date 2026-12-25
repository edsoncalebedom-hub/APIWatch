import { useScroll, useTransform } from 'motion/react'
import * as m from 'motion/react-m'
import { useGlassBody } from './useGlassBody'

/** Fixed page background: a soft light that trails the pointer and a wash that builds on scroll. */
export function InteractiveGlow() {
  const { zone } = useGlassBody('glow')
  const { scrollYProgress } = useScroll()
  const wash = useTransform(scrollYProgress, [0, 0.45, 1], [0.15, 1, 0.55])
  return (
    <div className="ambient" aria-hidden="true">
      <m.div className="ambient-wash" style={{ opacity: wash }} />
      <div ref={zone} className="ambient-spot" />
    </div>
  )
}
