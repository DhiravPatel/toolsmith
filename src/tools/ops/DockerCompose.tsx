import { useMemo } from 'react'
import { ToolLayout } from '@/components/tool/Pane'
import { ConvertPanes, type Converted } from '@/components/tool/ConvertPanes'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { errorMessage } from '@/lib/format'
import { dockerRunToCompose } from './docker'

const SAMPLE = `docker run -d --name db \\
  -p 5432:5432 \\
  -e POSTGRES_PASSWORD=change-me \\
  -v pgdata:/var/lib/postgresql/data \\
  --restart unless-stopped \\
  postgres:16`

export default function DockerCompose() {
  const [input, setInput] = useToolState('input', '')
  useHandoff(setInput)
  const result = useMemo<Converted>(() => {
    if (!input.trim()) return null
    try {
      const { yaml, warnings } = dockerRunToCompose(input)
      return { text: yaml, notes: warnings }
    } catch (e) {
      return { error: errorMessage(e) }
    }
  }, [input])
  return (
    <ToolLayout>
      <ConvertPanes
        value={input}
        onChange={setInput}
        sample={SAMPLE}
        input={{ title: 'docker run', label: 'docker run command', placeholder: 'Paste a docker run command…' }}
        output={{ title: 'compose.yaml', label: 'Compose file', placeholder: 'The Compose file appears here.', language: 'yaml' }}
        result={result}
        fileName="compose.yaml"
        sendTo={['json-yaml', 'text-diff']}
      />
    </ToolLayout>
  )
}
