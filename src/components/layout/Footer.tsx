import { Link } from 'react-router-dom'

export function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-6 text-[13px] text-fg-muted sm:px-6">
        <p>Toolsmith is free to use, with no account.</p>
        <p className="flex gap-6">
          <Link to="/tools" className="hover:text-fg">
            All tools
          </Link>
          <Link to="/privacy" className="hover:text-fg">
            Privacy
          </Link>
        </p>
      </div>
    </footer>
  )
}
