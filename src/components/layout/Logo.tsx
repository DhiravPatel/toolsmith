import { Link } from 'react-router-dom'
import { cn } from '@/lib/cn'

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-7', className)} aria-hidden>
      <rect width="32" height="32" rx="8" className="fill-inverse" />
      <path d="M8 11.5h16l-2 3.5H10z" fill="#fb923c" />
      <path d="M13 15h6v4.5c0 .8-.7 1.5-1.5 1.5h-3c-.8 0-1.5-.7-1.5-1.5z" className="fill-inverse-fg" />
      <rect x="10" y="21.5" width="12" height="2.5" rx="1.25" className="fill-inverse-fg" />
    </svg>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link to="/" className={cn('flex shrink-0 items-center gap-2 rounded-lg text-fg', className)} aria-label="Toolsmith home">
      <LogoMark />
      <span className="text-[15px] font-semibold tracking-tight">Toolsmith</span>
    </Link>
  )
}
