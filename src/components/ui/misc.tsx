import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-[var(--radius-card)] border border-line bg-surface shadow-card', className)} {...rest} />
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd className={cn('inline-flex h-5 min-w-5 items-center justify-center rounded border border-line-strong bg-surface-2 px-1 font-sans text-[11px] font-medium text-fg-muted', className)}>
      {children}
    </kbd>
  )
}

export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info'

const toneSoft: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-fg-muted ring-line',
  accent: 'bg-accent-soft text-accent-soft-fg ring-accent/20',
  success: 'bg-success-soft text-success ring-success/20',
  warning: 'bg-warning-soft text-warning ring-warning/20',
  danger: 'bg-danger-soft text-danger ring-danger/20',
  info: 'bg-info-soft text-info ring-info/20',
}

export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: Tone; className?: string }) {
  return <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ring-1 ring-inset', toneSoft[tone], className)}>{children}</span>
}

export function Notice({ tone = 'info', title, children, className, icon }: { tone?: Exclude<Tone, 'neutral' | 'accent'>; title?: ReactNode; children?: ReactNode; className?: string; icon?: ReactNode }) {
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cn('flex gap-2.5 rounded-xl px-3.5 py-2.5 text-[13px] ring-1 ring-inset [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0', toneSoft[tone], className)}>
      {icon}
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cn('break-words', title && 'mt-0.5 opacity-90')}>{children}</div>}
      </div>
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <span className={cn('inline-block size-5 animate-spin rounded-full border-2 border-line-strong border-t-accent', className)} aria-hidden />
}

/** Centered empty/zero state with an icon, title, text and optional actions. */
export function EmptyState({ icon, title, children, actions, className }: { icon?: ReactNode; title: ReactNode; children?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      {icon && <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-surface-2 text-fg-muted ring-1 ring-line [&_svg]:size-6">{icon}</div>}
      <p className="text-[15px] font-semibold text-fg">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-fg-muted">{children}</div>}
      {actions && <div className="mt-5 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  )
}

/** Small label/value stat. */
export function Stat({ label, value, className }: { label: ReactNode; value: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0 rounded-xl border border-line bg-surface px-3.5 py-2.5', className)}>
      <div className="truncate text-[11px] font-medium tracking-wide text-fg-subtle uppercase">{label}</div>
      <div className="mt-0.5 truncate font-mono text-[15px] font-semibold text-fg tabular-nums">{value}</div>
    </div>
  )
}

/** Platform-aware modifier key label. */
export const MOD_KEY = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl'
