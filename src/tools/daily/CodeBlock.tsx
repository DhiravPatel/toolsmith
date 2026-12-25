import { CopyButton } from '@/components/tool/actions'
import { cn } from '@/lib/cn'
import type { Piece } from './recipe'

/** A command or query to copy. Pieces marked as the user's own are highlighted. */
export function CodeBlock({ code, label, className }: { code: string | Piece[]; label: string; className?: string }) {
  const text = typeof code === 'string' ? code : code.map((p) => p.text).join('')
  return (
    <div className={cn('relative rounded-md border border-line bg-surface-2', className)}>
      <pre className="overflow-x-auto py-2.5 pr-11 pl-3 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap text-fg">
        {typeof code === 'string'
          ? code
          : code.map((p, i) =>
              p.mine ? (
                <span key={i} className="text-accent">
                  {p.text}
                </span>
              ) : (
                p.text
              ),
            )}
      </pre>
      <div className="absolute top-1 right-1">
        <CopyButton text={text} label={label} />
      </div>
    </div>
  )
}
