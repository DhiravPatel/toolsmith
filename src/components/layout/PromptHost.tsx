import { Dialog } from '../ui/Dialog'
import { Button } from '../ui/Button'
import { usePrompts } from '@/store/prompts'

/** Renders the global confirm prompt. */
export function PromptHost() {
  const confirm = usePrompts((s) => s.confirm)
  return (
    <Dialog
      open={Boolean(confirm)}
      onOpenChange={(o) => !o && confirm?.resolve(false)}
      title={confirm?.title ?? ''}
      description={confirm?.description}
      size="sm"
      footer={
        <>
          <Button onClick={() => confirm?.resolve(false)}>Cancel</Button>
          <Button variant={confirm?.destructive ? 'danger' : 'primary'} onClick={() => confirm?.resolve(true)} autoFocus>
            {confirm?.confirmLabel}
          </Button>
        </>
      }
    />
  )
}
