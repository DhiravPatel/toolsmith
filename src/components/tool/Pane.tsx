import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** Vertical stack for a tool's body. Fills the workspace height. */
export function ToolLayout({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex min-h-0 flex-1 flex-col gap-3', className)}>{children}</div>
}

/** Row of options above the panes. Wraps on small screens. */
export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex flex-wrap items-center gap-2', className)}>{children}</div>
}

/** Thin vertical divider for toolbars. */
export const ToolbarDivider = () => <span className="mx-1 hidden h-5 w-px bg-line sm:block" aria-hidden />

/**
 * Responsive grid of panes that grows to fill the remaining height.
 * `cols` applies from the lg breakpoint; below that panes stack.
 */
export function Panes({ children, cols = 2, className, minHeight = 'min-h-[420px]' }: { children: ReactNode; cols?: 1 | 2 | 3; className?: string; minHeight?: string }) {
  return (
    <div
      className={cn(
        'grid min-h-0 flex-1 gap-3 [grid-auto-rows:minmax(380px,1fr)]',
        cols === 2 && 'lg:grid-cols-2',
        cols === 3 && 'lg:grid-cols-3',
        'lg:[grid-auto-rows:1fr]',
        minHeight,
        className,
      )}
    >
      {children}
    </div>
  )
}

interface PaneProps {
  title: ReactNode
  /** Small text/badges after the title (sizes, counts, validity). */
  meta?: ReactNode
  actions?: ReactNode
  footer?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
  /** Children fill the body absolutely (editors). Set false for flowing content. */
  fill?: boolean
}

/** A titled, bordered panel. Editors inside fill the body. */
export function Pane({ title, meta, actions, footer, children, className, bodyClassName, fill = true }: PaneProps) {
  return (
    <section className={cn('flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface shadow-card', className)}>
      <header className="flex min-h-10 shrink-0 items-center gap-2 border-b border-line pr-1.5 pl-3.5 max-sm:flex-wrap max-sm:py-1">
        <h2 className="shrink-0 text-[13px] font-semibold text-fg">{title}</h2>
        {meta && <div className="flex min-w-0 items-center gap-1.5 truncate text-xs text-fg-subtle">{meta}</div>}
        {actions && <div className="ml-auto flex shrink-0 items-center gap-0.5 max-sm:shrink max-sm:flex-wrap max-sm:justify-end">{actions}</div>}
      </header>
      <div className={cn('relative min-h-0 flex-1', !fill && 'overflow-auto', bodyClassName)}>{fill ? <div className="absolute inset-0 overflow-auto">{children}</div> : children}</div>
      {footer && <footer className="shrink-0 border-t border-line px-3.5 py-2 text-xs text-fg-muted">{footer}</footer>}
    </section>
  )
}
