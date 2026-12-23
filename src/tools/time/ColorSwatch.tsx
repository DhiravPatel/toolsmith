import type { CSSProperties, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { readableOn } from './swatchUtil'

/** Clickable colour chip that loads its colour. */
export function SwatchButton({ hex, label, sub, onPick, active, className, style }: { hex: string; label?: ReactNode; sub?: ReactNode; onPick: (hex: string) => void; active?: boolean; className?: string; style?: CSSProperties }) {
  return (
    <button
      type="button"
      onClick={() => onPick(hex)}
      title={`Load ${hex}`}
      aria-label={`Load ${hex}${typeof label === 'string' ? ` (${label})` : ''}`}
      className={cn(
        'group relative flex min-w-0 flex-col items-start justify-end overflow-hidden rounded-lg p-1.5 text-left ring-1 ring-black/10 ring-inset transition-transform hover:z-10 hover:scale-[1.04] focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none dark:ring-white/10',
        active && 'ring-2 ring-accent ring-offset-2 ring-offset-surface',
        className,
      )}
      style={{ background: hex, color: readableOn(hex), ...style }}
    >
      {label !== undefined && <span className="text-[11px] leading-tight font-semibold">{label}</span>}
      {sub !== undefined && <span className="font-mono text-[10px] leading-tight opacity-80">{sub}</span>}
    </button>
  )
}
