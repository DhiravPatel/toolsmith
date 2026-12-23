import { useEffect, useLayoutEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useHandoffStore } from '@/store/handoff'
import { toolById } from '@/tools/registry'
import { useToolId } from './useToolState'

/**
 * Receive text sent from another tool ("Send to…"). `onReceive` runs once on
 * mount if something was sent to this tool.
 */
export function useHandoff(onReceive: (text: string) => void) {
  const toolId = useToolId()
  const cb = useRef(onReceive)
  useLayoutEffect(() => {
    cb.current = onReceive
  })
  useEffect(() => {
    const got = useHandoffStore.getState().take(toolId)
    if (got) {
      cb.current(got.text)
      const from = got.from ? toolById(got.from)?.name : null
      if (from) toast.message(`Received from ${from}`)
    }
  }, [toolId])
}

/** Returns a function that sends text to another tool and opens it. */
export function useSendTo() {
  const navigate = useNavigate()
  const from = useToolId()
  return (target: string, text: string) => {
    useHandoffStore.getState().send(target, text, from)
    navigate(`/tools/${target}`)
  }
}
