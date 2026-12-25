/** Kubernetes Secrets: read the Base64 values, or write one from .env lines. Pure. */
import { parseAllDocuments, stringify } from 'yaml'
import { parseEnv } from '../ops/env'

const toBase64 = (s: string) => btoa(Array.from(new TextEncoder().encode(s), (b) => String.fromCharCode(b)).join(''))
function fromBase64(s: string): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0)))
  } catch {
    return null
  }
}

export interface KubeSecret {
  name: string
  namespace: string
  type: string
  /** value is null when it is not text, such as a keystore file. */
  entries: { key: string; value: string | null; raw: string }[]
}

export function readSecrets(yaml: string): KubeSecret[] {
  const docs = parseAllDocuments(yaml)
  if (!Array.isArray(docs)) return []
  const bad = docs.find((d) => d.errors.length)
  if (bad) throw new Error(`This is not valid YAML. ${bad.errors[0].message.split('\n')[0]}`)
  const items = docs.flatMap((d) => {
    const o = d.toJS() as Record<string, unknown> | null
    return o?.kind === 'List' && Array.isArray(o.items) ? (o.items as Record<string, unknown>[]) : o ? [o] : []
  })
  const out = items.filter((o) => o.kind === 'Secret').map((o) => {
    const meta = (o.metadata ?? {}) as Record<string, unknown>
    const data = Object.entries((o.data ?? {}) as Record<string, unknown>).map(([key, v]) => ({ key, raw: String(v ?? ''), value: fromBase64(String(v ?? '')) }))
    const plain = Object.entries((o.stringData ?? {}) as Record<string, unknown>).map(([key, v]) => ({ key, raw: String(v ?? ''), value: String(v ?? '') }))
    // Kubernetes lets stringData win when a key is in both.
    return { name: String(meta.name ?? 'secret'), namespace: String(meta.namespace ?? ''), type: String(o.type ?? 'Opaque'), entries: [...data.filter((d) => !plain.some((p) => p.key === d.key)), ...plain] }
  })
  if (!out.length) throw new Error('There is no Secret here. Paste the output of: kubectl get secret NAME -o yaml')
  return out
}

export function writeSecret(env: string, o: { name: string; namespace: string; plain: boolean }): { text: string; notes: string[] } {
  const { entries, problems } = parseEnv(env)
  const notes = [...problems]
  const bad = entries.filter((e) => !/^[-._a-zA-Z0-9]+$/.test(e.key))
  if (bad.length) notes.push(`Kubernetes does not allow these names: ${bad.map((b) => b.key).join(', ')}.`)
  const name = o.name.trim() || 'app-secrets'
  if (!/^[a-z0-9]([-a-z0-9.]*[a-z0-9])?$/.test(name)) notes.push('The Secret’s name can only have lower-case letters, numbers, dots and dashes.')
  if (!entries.length) return { text: '', notes }
  const values = Object.fromEntries(entries.map((e) => [e.key, o.plain ? e.value : toBase64(e.value)]))
  return { text: stringify({ apiVersion: 'v1', kind: 'Secret', metadata: { name, ...(o.namespace.trim() ? { namespace: o.namespace.trim() } : {}) }, type: 'Opaque', [o.plain ? 'stringData' : 'data']: values }, { lineWidth: 0 }), notes }
}

export function secretsToEnv(secrets: KubeSecret[]): string {
  const line = (e: KubeSecret['entries'][number]) => {
    if (e.value === null) return `# ${e.key} is a binary file, so it is left out`
    return `${e.key}=${/^[\w@%+=:,./-]*$/.test(e.value) ? e.value : /['\n]/.test(e.value) ? JSON.stringify(e.value) : `'${e.value}'`}`
  }
  return `${secrets.map((s) => `${secrets.length > 1 ? `# ${s.name}\n` : ''}${s.entries.map(line).join('\n')}`).join('\n\n')}\n`
}
