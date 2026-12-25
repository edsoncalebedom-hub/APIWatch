import { useEffect } from 'react'

export function usePageTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} · APIWatch` : 'APIWatch — Your APIs. Always under control.'
  }, [title])
}
