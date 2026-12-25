import { useMemo, useState } from 'react'
import { AlertCircle, KeySquare } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { ConvertPanes, type Converted } from '@/components/tool/ConvertPanes'
import { Pane, Panes, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { CopyButton, InputActions } from '@/components/tool/actions'
import { Checkbox, Input, Segmented, Switch } from '@/components/ui/Field'
import { EmptyState, Notice } from '@/components/ui/misc'
import { useDebounced } from '@/hooks/useDebounced'
import { useHandoff } from '@/hooks/useHandoff'
import { useToolState } from '@/hooks/useToolState'
import { errorMessage } from '@/lib/format'
import { KUBE_ENV_SAMPLE, KUBE_SAMPLE } from './dailySamples'
import { readSecrets, secretsToEnv, writeSecret, type KubeSecret } from './kube'

type Mode = 'read' | 'write'

export default function KubeSecrets() {
  const [mode, setMode] = useToolState<Mode>('mode', 'read')
  // Holds passwords, so neither side is ever saved.
  const [yaml, setYaml] = useState('')
  const [env, setEnv] = useState('')
  const [show, setShow] = useState(false)
  const [name, setName] = useToolState('name', '')
  const [namespace, setNamespace] = useToolState('namespace', '')
  const [plain, setPlain] = useToolState('plain', false)
  useHandoff((t) => {
    const isYaml = /^\s*(apiVersion|kind)\s*:/m.test(t)
    setMode(isYaml ? 'read' : 'write')
    if (isYaml) setYaml(t)
    else setEnv(t)
  })
  const yamlText = useDebounced(yaml, 150)
  const read = useMemo((): { secrets: KubeSecret[]; error: string | null } => {
    if (!yamlText.trim()) return { secrets: [], error: null }
    try {
      return { secrets: readSecrets(yamlText), error: null }
    } catch (e) {
      return { secrets: [], error: errorMessage(e) }
    }
  }, [yamlText])
  const written = useMemo((): Converted => (env.trim() ? writeSecret(env, { name, namespace, plain }) : null), [env, name, namespace, plain])
  return (
    <ToolLayout>
      <Toolbar className="gap-x-4">
        <Segmented<Mode> label="What to do" size="md" value={mode} onChange={setMode} options={[{ value: 'read', label: 'Read a Secret' }, { value: 'write', label: 'Make one from .env' }]} />
        {mode === 'read' ? (
          <Switch label="Show values" checked={show} onCheckedChange={setShow} className="gap-2" />
        ) : (
          <>
            <Input aria-label="Name" placeholder="app-secrets" value={name} onChange={(e) => setName(e.target.value)} className="h-8 w-40 font-mono text-[13px]" spellCheck={false} />
            <Input aria-label="Namespace" placeholder="namespace (optional)" value={namespace} onChange={(e) => setNamespace(e.target.value)} className="h-8 w-48 font-mono text-[13px]" spellCheck={false} />
            <Checkbox label="Keep values readable (stringData)" checked={plain} onChange={(e) => setPlain(e.target.checked)} />
          </>
        )}
      </Toolbar>
      {mode === 'write' ? (
        <ConvertPanes
          value={env}
          onChange={setEnv}
          sample={KUBE_ENV_SAMPLE}
          input={{ title: '.env file', label: '.env file', placeholder: 'Paste KEY=value lines' }}
          output={{ title: 'Secret', label: 'Kubernetes Secret', language: 'yaml', placeholder: 'The Secret will show here' }}
          result={written}
          fileName="secret.yaml"
        />
      ) : (
        <>
          {read.error && (
            <Notice tone="danger" icon={<AlertCircle />}>
              {read.error}
            </Notice>
          )}
          <Panes>
            <Pane title="Secret" actions={<InputActions value={yaml} onChange={setYaml} sample={KUBE_SAMPLE} accept=".yaml,.yml,.json,.txt" />}>
              <CodeEditor label="Kubernetes Secret" language="yaml" value={yaml} onChange={setYaml} placeholder="Paste the output of: kubectl get secret NAME -o yaml" />
            </Pane>
            <Pane title="Values" actions={read.secrets.length > 0 && <CopyButton withText size="xs" label="Copy as .env" text={() => secretsToEnv(read.secrets)} />}>
              {!read.secrets.length ? (
                <EmptyState icon={<KeySquare />} title="Paste a Secret to read it">
                  Values stay hidden until you turn on “Show values”.
                </EmptyState>
              ) : (
                read.secrets.map((s, i) => (
                  <section key={i}>
                    <h3 className="border-b border-line bg-surface-2 px-4 py-2 text-[13px] font-medium">
                      {s.name}
                      {s.namespace && <span className="font-normal text-fg-muted"> in {s.namespace}</span>}
                    </h3>
                    <dl className="divide-y divide-line">
                      {s.entries.map((e) => (
                        <div key={e.key} className="px-4 py-2.5">
                          <dt className="flex min-h-7 items-center justify-between gap-2 font-mono text-[13px] font-medium break-all">
                            {e.key}
                            {e.value !== null && <CopyButton text={e.value} label={`Copy ${e.key}`} size="xs" />}
                          </dt>
                          <dd className="font-mono text-[13px] break-all whitespace-pre-wrap text-fg-muted">{e.value === null ? <span className="font-sans">A binary file, or not valid Base64</span> : show ? e.value || '(empty)' : '••••••••'}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                ))
              )}
            </Pane>
          </Panes>
        </>
      )}
      <p className="text-xs text-fg-muted">Base64 is not encryption: anyone who can see a Secret file can read it, so don’t commit one to Git.</p>
    </ToolLayout>
  )
}
