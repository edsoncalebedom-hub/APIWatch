import type { ReactNode } from 'react'
import * as m from 'motion/react-m'

const tags = { div: m.div, li: m.li, section: m.section }

interface RevealOnScrollProps {
  children: ReactNode
  className?: string
  /** Position in a staggered group. */
  index?: number
  as?: keyof typeof tags
}

/** Fades and raises content into place the first time it enters the viewport. */
export function RevealOnScroll({ children, className, index = 0, as = 'div' }: RevealOnScrollProps) {
  const Tag = tags[as]
  return (
    <Tag
      className={className}
      initial={{ opacity: 0, y: 26 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.7, delay: index * 0.09, ease: [0.2, 0.7, 0.2, 1] }}
    >
      {children}
    </Tag>
  )
}
