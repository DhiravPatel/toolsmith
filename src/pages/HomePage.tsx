import { Link } from 'react-router-dom'
import { toolById, type ToolDef } from '@/tools/registry'
import { PasteBox } from '@/components/PasteBox'
import { ToolIndex } from '@/components/ToolIndex'
import { ToolIdContext } from '@/hooks/useToolState'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { usePrefs } from '@/store/prefs'

const notes = [
  { title: 'Your data stays here', text: 'Text and files are processed in this browser tab. There is no server to send them to, and no account to create.' },
  { title: 'Tools share their work', text: 'Open a file once and query, pivot or chart it. Send any result on to the next tool without copying it.' },
  { title: 'It keeps working offline', text: 'After the first visit the tools load without a connection. The SQL engine is fetched the first time you use it.' },
]

export default function HomePage() {
  useDocumentTitle()
  const favorites = usePrefs((s) => s.favorites)
  const recent = usePrefs((s) => s.recent)
  const back = [...new Set([...favorites, ...recent])].map(toolById).filter((t): t is ToolDef => Boolean(t)).slice(0, 6)

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-20 sm:px-6">
      <div className="pt-10 pb-7 sm:pt-16">
        <h1 className="max-w-[22ch] text-[2rem] leading-[1.12] font-semibold tracking-[-0.022em] text-balance text-fg sm:text-[2.75rem]">Paste it here. Toolsmith knows which tool it needs.</h1>
        <p className="mt-4 max-w-[58ch] text-base leading-relaxed text-pretty text-fg-muted">A workbench for the small jobs in development and data work: formatting, decoding, converting, comparing and querying. Nothing you paste leaves your browser.</p>
      </div>

      <ToolIdContext.Provider value="home">
        <PasteBox />
      </ToolIdContext.Provider>

      {back.length > 0 && (
        <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-fg-muted">
          <span>Recently used</span>
          {back.map((t) => (
            <Link key={t.id} to={`/tools/${t.id}`} className="text-accent underline-offset-4 hover:underline">
              {t.name}
            </Link>
          ))}
        </p>
      )}

      <div className="mt-14">
        <ToolIndex />
      </div>

      <dl className="mt-12 grid gap-x-10 gap-y-7 md:grid-cols-3">
        {notes.map((n) => (
          <div key={n.title}>
            <dt className="text-[15px] font-semibold text-fg">{n.title}</dt>
            <dd className="mt-1.5 max-w-[46ch] text-sm leading-relaxed text-fg-muted">{n.text}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
