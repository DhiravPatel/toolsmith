import { memo, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import { jsonType } from './lib'

/** Path like $.users[0].name for a key under a parent path. */
const childPath = (parent: string, key: string | number) => (typeof key === 'number' ? `${parent}[${key}]` : /^[A-Za-z_$][\w$]*$/.test(key) ? `${parent}.${key}` : `${parent}[${JSON.stringify(key)}]`)

function Scalar({ value }: { value: unknown }) {
  const t = jsonType(value)
  const cls = { string: 'text-[var(--syn-string)]', number: 'text-[var(--syn-number)]', boolean: 'text-[var(--syn-bool)]', null: 'text-[var(--syn-bool)] italic', object: '', array: '' }[t]
  return <span className={cls}>{t === 'string' ? JSON.stringify(value) : String(value)}</span>
}

const Node = memo(function Node({ name, value, path, depth, defaultOpen }: { name: string | number | null; value: unknown; path: string; depth: number; defaultOpen: number }) {
  const t = jsonType(value)
  const container = t === 'object' || t === 'array'
  const [open, setOpen] = useState(depth < defaultOpen)
  const entries = container ? (t === 'array' ? (value as unknown[]).map((v, i) => [i, v] as const) : Object.entries(value as object)) : []
  const label =
    name === null ? null : (
      <span className={typeof name === 'number' ? 'text-fg-subtle' : 'text-[var(--syn-property)]'}>
        {typeof name === 'number' ? name : JSON.stringify(name)}
        <span className="text-fg-subtle">: </span>
      </span>
    )
  return (
    <li role="treeitem" aria-expanded={container ? open : undefined} aria-selected={false}>
      <div className="group flex items-start gap-1 rounded px-1 hover:bg-surface-2">
        {container ? (
          <button type="button" onClick={() => setOpen(!open)} className="mt-[3px] shrink-0 rounded text-fg-subtle hover:text-fg" aria-label={open ? 'Collapse' : 'Expand'}>
            <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} aria-hidden />
          </button>
        ) : (
          <span className="w-3.5 shrink-0" />
        )}
        <span className="min-w-0 break-all">
          {label}
          {container ? (
            <button type="button" onClick={() => setOpen(!open)} className="text-fg-muted">
              {t === 'array' ? `[${open ? '' : ` ${entries.length} items `}${open ? '' : ']'}` : `{${open ? '' : ` ${entries.length} keys `}${open ? '' : '}'}`}
            </button>
          ) : (
            <Scalar value={value} />
          )}
        </span>
        <button
          type="button"
          onClick={() => copyText(path, `Copied path ${path}`)}
          className="ml-auto shrink-0 rounded px-1 font-sans text-[10px] text-fg-subtle opacity-0 group-hover:opacity-100 hover:text-fg focus-visible:opacity-100"
          title="Copy path"
        >
          {path}
        </button>
      </div>
      {container && open && (
        <>
          <ul role="group" className="ml-[7px] border-l border-line pl-2.5">
            {entries.slice(0, 2000).map(([k, v]) => (
              <Node key={k} name={k} value={v} path={childPath(path, k)} depth={depth + 1} defaultOpen={defaultOpen} />
            ))}
            {entries.length > 2000 && <li className="px-1 text-fg-subtle italic">… {entries.length - 2000} more not shown</li>}
          </ul>
          <div className="pl-5 text-fg-muted">{t === 'array' ? ']' : '}'}</div>
        </>
      )}
    </li>
  )
})

/** Collapsible JSON tree with click-to-copy paths. */
export function JsonTree({ value, defaultOpen = 2 }: { value: unknown; defaultOpen?: number }) {
  return (
    <ul role="tree" aria-label="JSON tree" className="p-3 font-mono text-[12.5px] leading-6">
      <Node name={null} value={value} path="$" depth={0} defaultOpen={defaultOpen} />
    </ul>
  )
}
