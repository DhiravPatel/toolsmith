import { useState } from 'react'
import { AlertCircle, KeySquare } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { OutputActions } from '@/components/tool/actions'
import { Button } from '@/components/ui/Button'
import { Segmented, Select } from '@/components/ui/Field'
import { EmptyState, Notice } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { errorMessage } from '@/lib/format'
import { generateKeys, KEY_KINDS, type KeyKind, type KeyPairText } from './keys'

export default function KeyGenerator() {
  const [kind, setKind] = useToolState<KeyKind>('kind', 'ed25519')
  const [format, setFormat] = useToolState<'pem' | 'jwk' | 'ssh'>('format', 'pem')
  // Private keys stay in memory and are never written to storage.
  const [keys, setKeys] = useState<KeyPairText | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const make = async () => {
    setBusy(true)
    setError(null)
    try {
      setKeys(await generateKeys(kind))
    } catch (e) {
      setKeys(null)
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  const pub = !keys ? '' : format === 'pem' ? keys.publicPem : format === 'jwk' ? keys.publicJwk : keys.ssh
  const priv = !keys ? '' : format === 'jwk' ? keys.privateJwk : format === 'ssh' ? keys.sshPrivate : keys.privatePem
  const ext = format === 'jwk' ? 'jwk.json' : 'pem'
  return (
    <ToolLayout>
      <Toolbar>
        <Select
          aria-label="Key type"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as KeyKind)
            setKeys(null)
          }}
          className="h-8 w-auto text-[13px]"
        >
          {KEY_KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </Select>
        <Segmented
          label="Format"
          value={format}
          onChange={setFormat}
          options={[
            { value: 'pem', label: 'PEM' },
            { value: 'jwk', label: 'JWK' },
            { value: 'ssh', label: 'SSH' },
          ]}
        />
        <Button size="sm" variant="primary" loading={busy} onClick={() => void make()}>
          {keys ? 'Make a new pair' : 'Make a key pair'}
        </Button>
        <span className="text-xs text-fg-subtle">{KEY_KINDS.find((k) => k.value === kind)?.use}</span>
      </Toolbar>
      {error && (
        <Notice tone="danger" icon={<AlertCircle />}>
          {error}
        </Notice>
      )}
      {!keys ? (
        <Pane title="Key pair" className="min-h-72 flex-1" fill={false}>
          <EmptyState icon={<KeySquare />} title="Make a public and private key">
            Your browser creates them on this device. They are not saved, so copy or download both before you leave.
          </EmptyState>
        </Pane>
      ) : (
        <Panes>
          <Pane title="Public key" meta="Safe to share" actions={<OutputActions text={pub} fileName={format === 'ssh' ? 'id_key.pub' : `public.${ext}`} />}>
            <CodeEditor label="Public key" value={pub} readOnly language={format === 'jwk' ? 'json' : 'text'} />
          </Pane>
          <Pane title="Private key" meta="Keep this secret" actions={<OutputActions text={priv} fileName={format === 'ssh' ? 'id_key' : `private.${ext}`} />} footer={format === 'ssh' && 'Save this file, run chmod 600 on it, then use it with ssh -i. It has no passphrase.'}>
            <CodeEditor label="Private key" value={priv} readOnly language={format === 'jwk' ? 'json' : 'text'} />
          </Pane>
        </Panes>
      )}
    </ToolLayout>
  )
}
