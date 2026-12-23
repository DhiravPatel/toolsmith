import { useMemo } from 'react'
import CodeMirror, { EditorView, type Extension, type ReactCodeMirrorRef } from '@uiw/react-codemirror'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags as t } from '@lezer/highlight'
import { json } from '@codemirror/lang-json'
import { sql } from '@codemirror/lang-sql'
import { yaml } from '@codemirror/lang-yaml'
import { xml } from '@codemirror/lang-xml'
import { markdown } from '@codemirror/lang-markdown'
import { html } from '@codemirror/lang-html'
import { javascript } from '@codemirror/lang-javascript'
import { usePrefs } from '@/store/prefs'
import { cn } from '@/lib/cn'

export type EditorLanguage = 'json' | 'yaml' | 'xml' | 'sql' | 'markdown' | 'html' | 'javascript' | 'typescript' | 'text'

const languages: Record<EditorLanguage, () => Extension | null> = {
  json: () => json(),
  yaml: () => yaml(),
  xml: () => xml(),
  sql: () => sql(),
  markdown: () => markdown(),
  html: () => html(),
  javascript: () => javascript(),
  typescript: () => javascript({ typescript: true }),
  text: () => null,
}

/** One theme for light and dark: everything reads CSS variables. */
const theme = EditorView.theme({
  '&': { backgroundColor: 'transparent', color: 'var(--fg)', height: '100%' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.6' },
  '.cm-content': { caretColor: 'var(--accent)', padding: '10px 0' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--accent)', borderLeftWidth: '2px' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'color-mix(in srgb, var(--accent) 22%, transparent) !important' },
  '.cm-gutters': { backgroundColor: 'transparent', color: 'var(--fg-subtle)', border: 'none', paddingLeft: '4px' },
  '.cm-lineNumbers .cm-gutterElement': { minWidth: '2.2em', paddingRight: '10px', fontSize: '0.92em' },
  '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--fg) 4%, transparent)' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--fg)' },
  '.cm-foldGutter .cm-gutterElement': { color: 'var(--fg-subtle)' },
  '.cm-placeholder': { color: 'var(--fg-subtle)' },
  '.cm-matchingBracket': { backgroundColor: 'color-mix(in srgb, var(--accent) 20%, transparent)', outline: 'none' },
  '.cm-searchMatch': { backgroundColor: 'color-mix(in srgb, #facc15 35%, transparent)' },
  '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'color-mix(in srgb, #f97316 45%, transparent)' },
  '.cm-tooltip': { backgroundColor: 'var(--surface)', border: '1px solid var(--line)', borderRadius: '8px', color: 'var(--fg)' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-soft-fg)' },
  '.cm-panels': { backgroundColor: 'var(--surface-2)', color: 'var(--fg)', borderColor: 'var(--line)' },
  '.cm-panels input, .cm-panels button': { fontFamily: 'var(--font-sans)', fontSize: '12px' },
  '.cm-textfield': { backgroundColor: 'var(--surface)', border: '1px solid var(--line-strong)', borderRadius: '6px', color: 'var(--fg)' },
  '.cm-button': { backgroundImage: 'none', backgroundColor: 'var(--surface)', border: '1px solid var(--line-strong)', borderRadius: '6px', color: 'var(--fg)' },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--surface-2)', border: '1px solid var(--line)', color: 'var(--fg-muted)', borderRadius: '4px', padding: '0 4px' },
  '.cm-lintRange-error': { backgroundImage: 'none', textDecoration: 'underline wavy var(--danger)' },
})

const highlight = syntaxHighlighting(
  HighlightStyle.define([
    { tag: [t.keyword, t.operatorKeyword, t.modifier, t.controlKeyword, t.definitionKeyword], color: 'var(--syn-keyword)' },
    { tag: [t.string, t.special(t.string), t.regexp], color: 'var(--syn-string)' },
    { tag: [t.number, t.integer, t.float], color: 'var(--syn-number)' },
    { tag: [t.bool, t.null, t.atom], color: 'var(--syn-bool)' },
    { tag: [t.propertyName, t.attributeName], color: 'var(--syn-property)' },
    { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: 'var(--syn-comment)', fontStyle: 'italic' },
    { tag: [t.tagName, t.typeName, t.className], color: 'var(--syn-tag)' },
    { tag: [t.attributeValue], color: 'var(--syn-string)' },
    { tag: [t.function(t.variableName), t.function(t.propertyName)], color: 'var(--syn-fn)' },
    { tag: [t.heading], color: 'var(--syn-tag)', fontWeight: '600' },
    { tag: [t.strong], fontWeight: '700' },
    { tag: [t.emphasis], fontStyle: 'italic' },
    { tag: [t.link, t.url], color: 'var(--syn-property)', textDecoration: 'underline' },
    { tag: [t.meta, t.processingInstruction], color: 'var(--syn-comment)' },
    { tag: [t.invalid], color: 'var(--danger)' },
  ]),
)

export interface CodeEditorProps {
  value: string
  onChange?: (value: string) => void
  language?: EditorLanguage
  placeholder?: string
  readOnly?: boolean
  /** Accessible name for the editor. */
  label: string
  className?: string
  /** Show line numbers + fold gutter (default true). */
  gutters?: boolean
  /** Override the global wrap setting. */
  wrap?: boolean
  extensions?: Extension[]
  editorRef?: React.Ref<ReactCodeMirrorRef>
  autoFocus?: boolean
  minHeight?: string
}

/**
 * Syntax-highlighted code editor (CodeMirror 6). Fills its parent's height;
 * put it in a container with a height (Pane does this).
 */
export function CodeEditor({ value, onChange, language = 'text', placeholder, readOnly, label, className, gutters = true, wrap, extensions, editorRef, autoFocus, minHeight }: CodeEditorProps) {
  const fontSize = usePrefs((s) => s.editorFontSize)
  const globalWrap = usePrefs((s) => s.editorWrap)
  const lineWrap = wrap ?? globalWrap

  const exts = useMemo(() => {
    const list: Extension[] = [theme, highlight, EditorView.contentAttributes.of({ 'aria-label': label })]
    const lang = languages[language]()
    if (lang) list.push(lang)
    if (lineWrap) list.push(EditorView.lineWrapping)
    if (extensions) list.push(...extensions)
    return list
  }, [language, lineWrap, label, extensions])

  return (
    <CodeMirror
      ref={editorRef}
      value={value}
      onChange={onChange}
      readOnly={readOnly}
      editable={!readOnly}
      placeholder={placeholder}
      autoFocus={autoFocus}
      theme="none"
      height="100%"
      minHeight={minHeight}
      extensions={exts}
      basicSetup={{
        lineNumbers: gutters,
        foldGutter: gutters,
        highlightActiveLine: !readOnly,
        highlightActiveLineGutter: !readOnly,
        autocompletion: language === 'sql',
        searchKeymap: true,
        tabSize: 2,
      }}
      className={cn('h-full min-h-0 overflow-hidden', className)}
      style={{ fontSize }}
    />
  )
}

export type { ReactCodeMirrorRef }
