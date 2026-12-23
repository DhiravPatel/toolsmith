import { useState, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** Checkerboard-backed image preview for (possibly transparent) images. */
export function ImagePreview({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  // Scale tiny images (icons) up so they're visible, keeping pixels crisp.
  const scale = size && Math.max(size.w, size.h) > 0 ? Math.max(1, Math.floor(128 / Math.max(size.w, size.h))) : 1
  const small = scale > 1
  return (
    <div
      className={cn('relative flex items-center justify-center overflow-hidden rounded-lg border border-line p-2', className)}
      style={{
        backgroundColor: 'var(--surface-2)',
        backgroundImage: 'linear-gradient(45deg, var(--surface-3) 25%, transparent 25%, transparent 75%, var(--surface-3) 75%), linear-gradient(45deg, var(--surface-3) 25%, transparent 25%, transparent 75%, var(--surface-3) 75%)',
        backgroundSize: '16px 16px',
        backgroundPosition: '0 0, 8px 8px',
      }}
    >
      <img
        src={src}
        alt={alt}
        onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
        className="max-h-full max-w-full object-contain"
        style={small ? { width: size!.w * scale, height: size!.h * scale, imageRendering: 'pixelated' } : undefined}
      />
      {size && (
        <span className="absolute right-2 bottom-2 rounded-md bg-surface/90 px-1.5 py-0.5 font-mono text-[11px] text-fg-muted ring-1 ring-line">
          {size.w} × {size.h}
          {small && ` · ${scale}×`}
        </span>
      )}
    </div>
  )
}

/** Compact definition-list row used by several tools. */
export function KeyValue({ label, children, mono = true, hint }: { label: ReactNode; children: ReactNode; mono?: boolean; hint?: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-baseline gap-3 border-b border-line px-3.5 py-2 last:border-b-0">
      <dt className="text-xs font-medium text-fg-subtle">{label}</dt>
      <dd className="min-w-0">
        <div className={cn('text-[13px] break-all text-fg', mono && 'font-mono')}>{children}</div>
        {hint && <div className="mt-0.5 text-xs text-fg-subtle">{hint}</div>}
      </dd>
    </div>
  )
}

/** Section heading inside a flowing pane. */
export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-center gap-2 px-3.5 pt-3 pb-1.5">
      <h3 className="text-[11px] font-semibold tracking-wide text-fg-subtle uppercase">{children}</h3>
      {aside && <div className="ml-auto flex items-center gap-1">{aside}</div>}
    </div>
  )
}

/** Shows a short excerpt of `text` around [index, index+length) with the bad part highlighted. */
export function ErrorSnippet({ text, index, length }: { text: string; index: number; length: number }) {
  const start = Math.max(0, index - 24)
  const end = Math.min(text.length, index + length + 24)
  return (
    <code className="mt-1.5 block overflow-x-auto rounded-md bg-surface px-2 py-1 font-mono text-xs whitespace-pre text-fg ring-1 ring-line">
      {start > 0 && '…'}
      {text.slice(start, index)}
      <mark className="rounded-sm bg-danger px-0.5 text-white dark:text-black">{text.slice(index, index + length) || ' '}</mark>
      {text.slice(index + length, end)}
      {end < text.length && '…'}
    </code>
  )
}
