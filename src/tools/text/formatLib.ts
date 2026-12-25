/** Prettier in the browser. Each language's parser loads the first time it is used. */
import type { Plugin } from 'prettier'
import type { EditorLanguage } from '@/components/tool/CodeEditor'
import type { Converted } from '@/components/tool/ConvertPanes'
import { errorMessage } from '@/lib/format'

export type CodeLang = 'js' | 'ts' | 'css' | 'scss' | 'less' | 'html' | 'vue' | 'graphql' | 'markdown' | 'yaml' | 'json'
type Loader = () => Promise<unknown>
const babel: Loader = () => import('prettier/plugins/babel')
const estree: Loader = () => import('prettier/plugins/estree')
const postcss: Loader = () => import('prettier/plugins/postcss')
const html: Loader = () => import('prettier/plugins/html')

export const CODE_LANGS: { value: CodeLang; label: string; parser: string; ext: string; editor: EditorLanguage; plugins: Loader[] }[] = [
  { value: 'js', label: 'JavaScript / JSX', parser: 'babel', ext: 'js', editor: 'javascript', plugins: [babel, estree] },
  { value: 'ts', label: 'TypeScript / TSX', parser: 'babel-ts', ext: 'ts', editor: 'typescript', plugins: [babel, estree] },
  { value: 'html', label: 'HTML', parser: 'html', ext: 'html', editor: 'html', plugins: [html, babel, estree, postcss] },
  { value: 'css', label: 'CSS', parser: 'css', ext: 'css', editor: 'text', plugins: [postcss] },
  { value: 'scss', label: 'SCSS', parser: 'scss', ext: 'scss', editor: 'text', plugins: [postcss] },
  { value: 'less', label: 'Less', parser: 'less', ext: 'less', editor: 'text', plugins: [postcss] },
  { value: 'vue', label: 'Vue', parser: 'vue', ext: 'vue', editor: 'html', plugins: [html, babel, estree, postcss] },
  { value: 'graphql', label: 'GraphQL', parser: 'graphql', ext: 'graphql', editor: 'text', plugins: [() => import('prettier/plugins/graphql')] },
  { value: 'markdown', label: 'Markdown', parser: 'markdown', ext: 'md', editor: 'markdown', plugins: [() => import('prettier/plugins/markdown')] },
  { value: 'yaml', label: 'YAML', parser: 'yaml', ext: 'yaml', editor: 'yaml', plugins: [() => import('prettier/plugins/yaml')] },
  { value: 'json', label: 'JSON', parser: 'json', ext: 'json', editor: 'json', plugins: [babel, estree] },
]

export interface FormatOptions {
  indent: '2' | '4' | 'tab'
  width: number
  semi: boolean
  single: boolean
}

export async function formatCode(code: string, lang: CodeLang, o: FormatOptions): Promise<Converted> {
  const meta = CODE_LANGS.find((l) => l.value === lang) ?? CODE_LANGS[0]
  try {
    const [{ format }, ...plugins] = await Promise.all([import('prettier/standalone'), ...meta.plugins.map((p) => p())])
    return { text: await format(code, { parser: meta.parser, plugins: plugins as Plugin[], printWidth: o.width, tabWidth: o.indent === '4' ? 4 : 2, useTabs: o.indent === 'tab', semi: o.semi, singleQuote: o.single }) }
  } catch (e) {
    // Prettier appends a code frame; the first line says what and where.
    return { error: `${errorMessage(e).split('\n')[0]}. Check that ${meta.label} is the right language.` }
  }
}

export function guessCodeLang(text: string): CodeLang | null {
  const t = text.trim()
  if (/^<(template|script)\b/i.test(t) && /<template\b/i.test(t)) return 'vue'
  if (/^<(!doctype|[a-z])/i.test(t)) return 'html'
  if (/^[{[]/.test(t)) {
    try {
      JSON.parse(t)
      return 'json'
    } catch {
      // Could still be code that starts with a brace.
    }
  }
  if (/^\s*(interface|type|enum|declare|namespace)\s+\w+/m.test(t) || /[\w)]\??:\s*(string|number|boolean|void|unknown|any)\b/.test(t)) return 'ts'
  if (/^\s*(import|export|const|let|var|function|class|async)\b/m.test(t) || /=>/.test(t)) return 'js'
  if (/^\s*(query|mutation|subscription|fragment)\b.*\{/m.test(t)) return 'graphql'
  if (/^\s*(\$[\w-]+\s*:|@(mixin|include|use|extend)\b)/m.test(t)) return 'scss'
  if (/^[^{}]*\{\s*[\w-]+\s*:[^{}]*\}/.test(t)) return 'css'
  return null
}
