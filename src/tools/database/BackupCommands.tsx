import { AlertTriangle } from 'lucide-react'
import { Pane, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { Checkbox, Field, Input, Segmented, Switch } from '@/components/ui/Field'
import { useToolState } from '@/hooks/useToolState'
import { CodeBlock } from '../daily/CodeBlock'
import { backupCommands, type BackupEngine, type BackupOptions, type What } from './backup'

const ENGINES: { value: BackupEngine; label: string }[] = [
  { value: 'postgresql', label: 'PostgreSQL' },
  { value: 'mysql', label: 'MySQL' },
  { value: 'mongodb', label: 'MongoDB' },
  { value: 'sqlite', label: 'SQLite' },
]
const HINT: Record<BackupEngine, { port: string; user: string; db: string; target: string }> = {
  postgresql: { port: '5432', user: 'postgres', db: 'my_database', target: 'my_database_restored' },
  mysql: { port: '3306', user: 'root', db: 'my_database', target: 'my_database_restored' },
  mongodb: { port: '27017', user: '', db: 'my_database', target: 'my_database_restored' },
  sqlite: { port: '', user: '', db: 'app.sqlite', target: 'restored.sqlite' },
}
const START: BackupOptions = { engine: 'postgresql', host: '', port: '', user: '', database: '', table: '', what: 'all', compressed: true, container: '', target: '' }

export default function BackupCommands() {
  const [o, setO] = useToolState<BackupOptions>('options', START)
  const [docker, setDocker] = useToolState('docker', false)
  const set = (p: Partial<BackupOptions>) => setO({ ...o, ...p })
  const h = HINT[o.engine]
  const server = o.engine !== 'sqlite'
  const inDocker = docker && server
  const commands = backupCommands({ ...o, what: o.engine === 'mongodb' || (o.engine === 'sqlite' && o.what === 'data') ? 'all' : o.what, container: inDocker ? o.container.trim() || 'my-container' : '' })
  const text = (label: string, key: 'host' | 'port' | 'user' | 'database' | 'table' | 'container' | 'target', placeholder: string, hint?: string) => (
    <Field label={label} hint={hint}>
      {(p) => <Input {...p} value={o[key]} placeholder={placeholder} onChange={(e) => set({ [key]: e.target.value })} className="font-mono" spellCheck={false} autoComplete="off" />}
    </Field>
  )
  return (
    <ToolLayout>
      <Toolbar>
        <Segmented label="Database type" size="md" value={o.engine} onChange={(engine) => set({ engine, port: '' })} options={ENGINES} />
      </Toolbar>
      <div className="grid gap-3 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
        <Pane title="Details" fill={false} bodyClassName="space-y-3.5 p-4">
          {text(server ? 'Database name' : 'Database file', 'database', h.db)}
          {text(o.engine === 'mongodb' ? 'Only this collection' : 'Only this table', 'table', 'All of them')}
          {server && <Switch label="It runs in Docker" checked={docker} onCheckedChange={setDocker} />}
          {inDocker && text('Container name', 'container', 'my-container', 'Run “docker ps” to find it.')}
          {server && !inDocker && (
            <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
              {text('Host', 'host', 'localhost')}
              {text('Port', 'port', h.port)}
            </div>
          )}
          {server && text('User', 'user', h.user || 'None')}
          {text(server ? 'Restore into' : 'Restore into file', 'target', server && o.database.trim() ? `${o.database.trim()}_restored` : h.target)}
          {o.engine !== 'mongodb' && <Segmented<What> label="What to back up" showLabel value={o.engine === 'sqlite' && o.what === 'data' ? 'all' : o.what} onChange={(what) => set({ what })} options={[{ value: 'all', label: 'Everything' }, { value: 'schema', label: 'Structure only' }, ...(server ? [{ value: 'data' as const, label: 'Rows only' }] : [])]} />}
          {server && <Checkbox label="Compress the file" description={o.engine === 'postgresql' ? 'Smaller, but only pg_restore can read it.' : 'Smaller, using gzip.'} checked={o.compressed} onChange={(e) => set({ compressed: e.target.checked })} />}
        </Pane>
        <Pane title="Commands" fill={false} footer="Passwords are never part of these commands, because your shell keeps a history of what you run. Try a restore now and then, so you know your backups work.">
          <ol className="divide-y divide-line">
            {commands.map((c) => (
              <li key={c.title} className="px-4 py-3.5">
                <h3 className="text-sm font-semibold text-fg">{c.title}</h3>
                <p className="mt-0.5 text-[13px] text-fg-muted">{c.about}</p>
                {c.careful && (
                  <p className="mt-1 flex items-start gap-1.5 text-[13px] text-warning">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    {c.careful}
                  </p>
                )}
                <CodeBlock code={c.code} label={`Copy: ${c.title}`} className="mt-2" />
              </li>
            ))}
          </ol>
        </Pane>
      </div>
    </ToolLayout>
  )
}
