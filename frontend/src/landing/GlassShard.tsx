import { useId } from 'react'

const shapes = {
  slab: 'M14 6 L84 24 Q92 27 90 35 L74 84 Q71 92 63 89 L46 66 Q42 60 35 58 L12 50 Q5 47 7 39 L7 13 Q8 5 14 6Z',
  quad: 'M22 14 L82 6 Q90 6 90 14 L86 74 Q85 82 77 84 L34 94 Q26 95 23 87 L10 30 Q9 17 22 14Z',
  prism: 'M50 8 Q56 5 59 12 L92 76 Q94 85 86 87 L16 92 Q6 91 9 82Z',
}

/** Bevelled chunk of glass: a faint body, an inner bevel and a bright outer rim. */
export function GlassShard({ shape, tone = 'light' }: { shape: keyof typeof shapes; tone?: 'light' | 'dark' }) {
  const id = useId()
  const dark = tone === 'dark'
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={dark ? '#9db9d8' : '#fff'} stopOpacity={dark ? 0.42 : 0.7} />
          <stop offset="0.5" stopColor="#bcd6f1" stopOpacity={dark ? 0.1 : 0.22} />
          <stop offset="1" stopColor={dark ? '#dcebfa' : '#a9c8ea'} stopOpacity={dark ? 0.24 : 0.5} />
        </linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={dark ? '#dcebfa' : '#9fb7d2'} stopOpacity={dark ? 0.55 : 0.95} />
          <stop offset="0.45" stopColor="#fff" stopOpacity={dark ? 0.12 : 0.95} />
          <stop offset="1" stopColor={dark ? '#9db9d8' : '#8facce'} stopOpacity={dark ? 0.4 : 0.95} />
        </linearGradient>
      </defs>
      <path d={shapes[shape]} fill={`url(#${id}f)`} stroke={`url(#${id}s)`} strokeWidth="2" />
      <path
        d={shapes[shape]}
        fill="none"
        stroke={`url(#${id}s)`}
        strokeWidth="2.2"
        opacity={dark ? 0.5 : 0.8}
        transform="translate(7.5 7.5) scale(0.85)"
      />
    </svg>
  )
}
