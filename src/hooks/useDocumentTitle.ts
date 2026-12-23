import { useEffect } from 'react'

const APP = 'Toolsmith'

/** Set a descriptive tab title per page. */
export function useDocumentTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP}` : `${APP} — Developer and data tools that never leave your browser`
  }, [title])
}
