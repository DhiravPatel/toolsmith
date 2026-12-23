import { Link } from 'react-router-dom'
import { Logo } from './Logo'
import { CATEGORIES, TOOLS } from '@/tools/registry'

const YEAR = new Date().getFullYear()

export function Footer() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 lg:grid-cols-[1fr_3fr]">
        <div className="space-y-3">
          <Logo />
          <p className="max-w-xs text-[13px] leading-relaxed text-fg-muted">Developer and data tools that never leave your browser. Free, private, no account.</p>
        </div>
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
          {CATEGORIES.map((c) => (
            <div key={c.id}>
              <h2 className="text-[13px] font-semibold text-fg">{c.short}</h2>
              <ul className="mt-3 space-y-2">
                {TOOLS.filter((t) => t.category === c.id).map((t) => (
                  <li key={t.id}>
                    <Link to={`/tools/${t.id}`} className="text-[13px] text-fg-muted hover:text-fg">
                      {t.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-5 py-5 text-xs text-fg-subtle">
          <p>© {YEAR} Toolsmith. Free forever, no account needed.</p>
          <p className="flex gap-4">
            <Link to="/privacy" className="hover:text-fg">
              Privacy
            </Link>
            <Link to="/tools" className="hover:text-fg">
              All tools
            </Link>
          </p>
        </div>
      </div>
    </footer>
  )
}
