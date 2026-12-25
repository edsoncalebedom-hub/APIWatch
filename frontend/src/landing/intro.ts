import { createContext, useContext, useEffect, useState } from 'react'

let played = false

/**
 * True for the first page view of a visit only; navigating back to the homepage
 * does not replay the opening, and reduced motion skips it entirely.
 */
export function useIntroDecision(): boolean {
  const [play] = useState(
    () => !played && !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    played = true
  }, [])
  return play
}

/** Seconds that entrance animations wait for the logo to hand over. */
export const INTRO_LEAD = 0.62

export const IntroContext = createContext(0)
export const useIntroLead = () => useContext(IntroContext)
