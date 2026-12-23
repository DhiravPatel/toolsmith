import { Link } from 'react-router-dom'
import { ArrowUpRight, Star } from 'lucide-react'
import type { ToolDef } from '@/tools/registry'
import { usePrefs } from '@/store/prefs'
import { cn } from '@/lib/cn'

export function ToolCard({ tool, className }: { tool: ToolDef; className?: string }) {
  const fav = usePrefs((s) => s.favorites.includes(tool.id))
  return (
    <Link
      to={`/tools/${tool.id}`}
      className={cn(
        'group relative flex flex-col gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-4 shadow-card transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lift',
        className,
      )}
    >
      <div className="flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-muted ring-1 ring-line transition-colors group-hover:bg-accent-soft group-hover:text-accent">
          <tool.icon className="size-[18px]" aria-hidden />
        </span>
        <h3 className="min-w-0 flex-1 truncate text-[14px] font-semibold text-fg">{tool.name}</h3>
        {fav && <Star className="size-3.5 shrink-0 fill-current text-accent" aria-label="Favourite" />}
        {tool.isNew && <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold text-accent-soft-fg">NEW</span>}
        <ArrowUpRight className="size-4 shrink-0 text-fg-subtle opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
      </div>
      <p className="line-clamp-2 text-[13px] leading-relaxed text-fg-muted">{tool.description}</p>
    </Link>
  )
}
