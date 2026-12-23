import { useMemo, useRef, type MouseEvent } from 'react'
import DOMPurify from 'dompurify'
import { Code2, Download, FileDown, FileText, ListTree } from 'lucide-react'
import { toast } from 'sonner'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { CopyButton, InputActions } from '@/components/tool/actions'
import { Segmented } from '@/components/ui/Field'
import { Button, IconButton } from '@/components/ui/Button'
import { Menu, MenuItem, MenuLabel } from '@/components/ui/Menu'
import { EmptyState } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { downloadText } from '@/lib/download'
import { formatNumber } from '@/lib/format'
import { buildHtmlDocument, documentTitle, markdownStats, renderMarkdown } from './markdownLib'

const SAMPLE = `# Project Aurora

A **fast**, _private_ toolkit for working with data — right in your browser.

## Features

- [x] GitHub-flavoured Markdown
- [x] Tables, task lists and ~~strikethrough~~
- [ ] World domination

## Quick start

\`\`\`bash
npm install aurora
npx aurora init
\`\`\`

| Command | Description        |
| ------- | ------------------ |
| \`init\`  | Create a project   |
| \`build\` | Bundle for release |

> Nothing you type here leaves your device.

Read the [documentation](https://example.com/docs) or jump back to [Features](#features).
`

type View = 'editor' | 'split' | 'preview'

// External links open in a new tab; DOMPurify drops target by default, so re-apply it safely.
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    const href = node.getAttribute('href') ?? ''
    if (href && !href.startsWith('#')) {
      node.setAttribute('target', '_blank')
      node.setAttribute('rel', 'noopener noreferrer')
    }
  }
})

const save = (text: string, name: string) => {
  if (!downloadText(text, name)) toast.error('Your browser blocked the download.')
}

const sanitize = (html: string) => DOMPurify.sanitize(html, { USE_PROFILES: { html: true } })

export default function MarkdownPreview() {
  const [input, setInput] = useToolState('input', '')
  const [view, setView] = useToolState<View>('view', 'split')
  useHandoff(setInput)
  const previewRef = useRef<HTMLDivElement>(null)

  const debounced = useDebounced(input, input.length > 100_000 ? 300 : 120)
  const rendered = useMemo(() => {
    const { html, headings } = renderMarkdown(debounced)
    return { html: sanitize(html), headings }
  }, [debounced])
  const stats = useMemo(() => markdownStats(debounced), [debounced])
  const title = documentTitle(rendered.headings)
  const baseName = title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'document'

  const scrollTo = (id: string) => {
    const el = previewRef.current?.querySelector<HTMLElement>(`#${CSS.escape(id)}`)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  // In-page anchors scroll the preview instead of changing the app URL.
  const onPreviewClick = (e: MouseEvent<HTMLDivElement>) => {
    const a = (e.target as HTMLElement).closest('a')
    const href = a?.getAttribute('href')
    if (href?.startsWith('#')) {
      e.preventDefault()
      scrollTo(decodeURIComponent(href.slice(1)))
    }
  }

  const showEditor = view !== 'preview'
  const showPreview = view !== 'editor'
  const minutes = stats.readingMinutes

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<View>
          label="Layout"
          value={view}
          onChange={setView}
          options={[
            { value: 'editor', label: 'Editor' },
            { value: 'split', label: 'Split' },
            { value: 'preview', label: 'Preview' },
          ]}
        />
        <Menu
          align="start"
          trigger={
            <IconButton size="sm" label="Table of contents" disabled={!rendered.headings.length || !showPreview}>
              <ListTree aria-hidden />
            </IconButton>
          }
        >
          <MenuLabel>Contents</MenuLabel>
          {rendered.headings.map((h, i) => (
            <MenuItem key={`${h.id}-${i}`} onSelect={() => scrollTo(h.id)}>
              <span className="block truncate" style={{ paddingLeft: `${(h.depth - 1) * 12}px` }}>
                {h.text || '(untitled)'}
              </span>
            </MenuItem>
          ))}
        </Menu>
        <span className="ml-auto text-xs text-fg-muted tabular-nums">
          {formatNumber(stats.words)} words · {minutes < 1 ? (stats.words ? '< 1 min read' : '0 min read') : `${Math.round(minutes)} min read`}
        </span>
        <span className="flex items-center gap-1">
          <Button size="xs" variant="ghost" icon={<Download aria-hidden />} disabled={!input} onClick={() => save(input, `${baseName}.md`)} aria-label="Download Markdown file">
            .md
          </Button>
          <Button size="xs" variant="ghost" icon={<FileDown aria-hidden />} disabled={!input} onClick={() => save(buildHtmlDocument(title, rendered.html), `${baseName}.html`)} aria-label="Download standalone HTML document">
            .html
          </Button>
          <CopyButton text={rendered.html} label="Copy HTML" size="xs" withText disabled={!input} />
        </span>
      </Toolbar>

      <Panes cols={showEditor && showPreview ? 2 : 1}>
        {showEditor && (
          <Pane title="Markdown" actions={<InputActions value={input} onChange={setInput} sample={SAMPLE} accept=".md,.markdown,.txt,text/markdown,text/plain" />}>
            <CodeEditor label="Markdown source" language="markdown" value={input} onChange={setInput} wrap placeholder="Write or paste Markdown…" />
          </Pane>
        )}
        {showPreview && (
          <Pane
            title="Preview"
            fill={false}
            actions={!showEditor && <InputActions value={input} onChange={setInput} sample={SAMPLE} accept=".md,.markdown,.txt,text/markdown,text/plain" />}
          >
            {debounced.trim() ? (
              <div ref={previewRef} onClick={onPreviewClick} className="prose-doc mx-auto max-w-3xl px-6 py-5" dangerouslySetInnerHTML={{ __html: rendered.html }} />
            ) : (
              <EmptyState icon={view === 'preview' ? <FileText /> : <Code2 />} title="Nothing to preview yet">
                {view === 'preview' ? 'Switch to Split or Editor to write Markdown, or load the sample.' : 'Start typing Markdown on the left — the preview updates as you type.'}
              </EmptyState>
            )}
          </Pane>
        )}
      </Panes>
    </ToolLayout>
  )
}
