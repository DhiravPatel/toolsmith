import { useMemo } from 'react'
import { AlertCircle, ArrowLeftRight } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { InputActions, OutputActions } from '@/components/tool/actions'
import { Segmented, Switch } from '@/components/ui/Field'
import { Badge, Notice } from '@/components/ui/misc'
import { Button } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { formatBytes } from '@/lib/format'
import { jsonToYaml, yamlToJson } from './convert'
import type { Indent } from './lib'

type Direction = 'json2yaml' | 'yaml2json'

const JSON_SAMPLE = JSON.stringify(
  {
    apiVersion: 'apps/v1',
    kind: 'Deployment',
    metadata: { name: 'web', labels: { app: 'web', tier: 'frontend' } },
    spec: {
      replicas: 3,
      selector: { matchLabels: { app: 'web' } },
      template: {
        metadata: { labels: { app: 'web' } },
        spec: {
          containers: [
            { name: 'web', image: 'nginx:1.27', ports: [{ containerPort: 80 }], env: [{ name: 'LOG_LEVEL', value: 'info' }], resources: { limits: { cpu: '500m', memory: '256Mi' } } },
          ],
        },
      },
    },
  },
  null,
  2,
)

const YAML_SAMPLE = `# Two documents: they become a JSON array
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector:
    app: web
  ports:
    - port: 80
      targetPort: 8080
---
apiVersion: v1
kind: ConfigMap
metadata:
  name: web-config
data:
  LOG_LEVEL: info
  FEATURE_FLAGS: "search,checkout"
  retries: 3
`

export default function JsonYaml() {
  const [input, setInput] = useToolState('input', '')
  const [direction, setDirection] = useToolState<Direction>('direction', 'json2yaml')
  const [yamlIndent, setYamlIndent] = useToolState<2 | 4>('yamlIndent', 2)
  const [jsonIndent, setJsonIndent] = useToolState<Indent>('jsonIndent', 2)
  const [sortKeys, setSortKeys] = useToolState('sortKeys', false)
  useHandoff((text) => {
    setInput(text)
    // Guess the direction from what was sent.
    setDirection(/^\s*[[{]/.test(text) ? 'json2yaml' : 'yaml2json')
  })

  const toYaml = direction === 'json2yaml'
  const debounced = useDebounced(input, input.length > 200_000 ? 300 : 100)
  const result = useMemo(() => {
    if (!debounced.trim()) return null
    return toYaml ? jsonToYaml(debounced, { indent: yamlIndent, sortKeys }) : yamlToJson(debounced, { indent: jsonIndent, sortKeys })
  }, [debounced, toYaml, yamlIndent, jsonIndent, sortKeys])

  const output = result?.ok ? result.text : ''
  const documents = result?.ok && 'documents' in result ? (result.documents as number) : null

  const swap = () => {
    setDirection(toYaml ? 'yaml2json' : 'json2yaml')
    if (output) setInput(output)
  }

  const inLang = toYaml ? 'JSON' : 'YAML'
  const outLang = toYaml ? 'YAML' : 'JSON'

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<Direction>
          label="Direction"
          value={direction}
          onChange={setDirection}
          options={[
            { value: 'json2yaml', label: 'JSON → YAML' },
            { value: 'yaml2json', label: 'YAML → JSON' },
          ]}
        />
        <Button size="sm" variant="ghost" icon={<ArrowLeftRight aria-hidden />} onClick={swap} title="Swap: use the output as the new input">
          Swap
        </Button>
        <ToolbarDivider />
        {toYaml ? (
          <Segmented<string>
            label="YAML indent"
            value={String(yamlIndent)}
            onChange={(v) => setYamlIndent(Number(v) as 2 | 4)}
            options={[
              { value: '2', label: '2 spaces' },
              { value: '4', label: '4 spaces' },
            ]}
          />
        ) : (
          <Segmented<string>
            label="JSON indent"
            value={String(jsonIndent)}
            onChange={(v) => setJsonIndent(v === 'tab' ? 'tab' : (Number(v) as 2 | 4))}
            options={[
              { value: '2', label: '2 spaces' },
              { value: '4', label: '4 spaces' },
              { value: 'tab', label: 'Tab' },
            ]}
          />
        )}
        <ToolbarDivider />
        <Switch label="Sort keys" checked={sortKeys} onCheckedChange={setSortKeys} className="gap-2" />
      </Toolbar>

      {result && !result.ok && (
        <Notice tone="danger" icon={<AlertCircle />} title={`Invalid ${result.source.toUpperCase()}${result.error.line ? ` at line ${result.error.line}${result.error.column ? `, column ${result.error.column}` : ''}` : ''}`}>
          {result.error.message}
        </Notice>
      )}

      <Panes>
        <Pane
          title={inLang}
          meta={input && <span>{formatBytes(new Blob([input]).size)}</span>}
          actions={<InputActions value={input} onChange={setInput} sample={toYaml ? JSON_SAMPLE : YAML_SAMPLE} accept={toYaml ? '.json,.txt,application/json' : '.yaml,.yml,.txt'} />}
        >
          <CodeEditor
            label={`${inLang} input`}
            language={toYaml ? 'json' : 'yaml'}
            value={input}
            onChange={setInput}
            placeholder={toYaml ? 'Paste JSON to convert to YAML…' : 'Paste YAML (multiple documents separated by --- are supported)…'}
          />
        </Pane>
        <Pane
          title={outLang}
          meta={
            result?.ok && (
              <>
                {documents !== null && documents > 1 && <Badge tone="info">{documents} documents → array</Badge>}
                <span>{formatBytes(new Blob([output]).size)}</span>
              </>
            )
          }
          actions={<OutputActions text={output} fileName={toYaml ? 'data.yaml' : 'data.json'} sendTo={toYaml ? undefined : ['json-formatter', 'json-to-types', 'json-query', 'json-diff']} />}
        >
          <CodeEditor label={`${outLang} output`} language={toYaml ? 'yaml' : 'json'} value={output} readOnly placeholder={`${outLang} appears here.`} />
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
