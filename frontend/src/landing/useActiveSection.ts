import { useEffect, useState } from 'react'

/** Reports the `data-spy` value of the section crossing the middle of the viewport. */
export function useActiveSection(enabled: boolean): string | null {
  const [active, setActive] = useState<string | null>(null)
  useEffect(() => {
    if (!enabled) return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const name = (entry.target as HTMLElement).dataset.spy ?? null
          if (entry.isIntersecting) setActive(name)
        }
      },
      { rootMargin: '-42% 0px -56% 0px' },
    )
    for (const el of document.querySelectorAll('[data-spy]')) observer.observe(el)
    return () => observer.disconnect()
  }, [enabled])
  return enabled ? active : null
}
