import { Link } from 'react-router-dom'
import { cn } from '@/lib/cn'

/** Anvil mark, drawn solid so it holds up at 16px. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn('size-6 text-accent', className)} fill="currentColor" aria-hidden>
      <path d="M8 5h14v3.5c-3.6 0-6 1.6-6 4.5 0 1.900 1 3 3 3.500V20H6v-3.500c2-.5 3-1.600 3-3.500v-.5C5 12.500 2.200 10.300 1.500 6.500H8z" />
    </svg>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link to="/" className={cn('flex shrink-0 items-center gap-2 text-fg', className)} aria-label="Toolsmith home">
      <LogoMark />
      <span className="text-base font-semibold tracking-[-0.015em]">Toolsmith</span>
    </Link>
  )
}
