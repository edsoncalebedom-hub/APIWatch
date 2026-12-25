import type { SVGProps } from 'react'

const frame = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const

/** Target with an arrow in the bullseye. */
export function TargetIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...frame} {...props}>
      <path d="M20.2 9.6A9 9 0 1 1 14.4 3.8" />
      <path d="M15.6 10.9a4.8 4.8 0 1 1-2.5-2.5" />
      <circle cx="11.2" cy="12.8" r="1" />
      <path d="M12 12l6.2-6.2M18.2 5.8V3l2.6-1.2v2.4H23L21.6 6.6h-2.8z" />
    </svg>
  )
}

/** Three outlined, rising bars. */
export function BarsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...frame} {...props}>
      <rect x="2.5" y="13" width="4.6" height="8" rx="1.2" />
      <rect x="9.7" y="9" width="4.6" height="12" rx="1.2" />
      <rect x="16.9" y="3" width="4.6" height="18" rx="1.2" />
    </svg>
  )
}
