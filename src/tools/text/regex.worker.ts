import { runRegexJob, type WorkerRequest, type WorkerResponse } from './regexLib'

// Runs user patterns off the main thread so catastrophic backtracking cannot
// freeze the UI; the page terminates this worker when it takes too long.
const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null
  postMessage: (msg: WorkerResponse) => void
}

ctx.onmessage = (e) => {
  try {
    ctx.postMessage(runRegexJob(e.data))
  } catch (err) {
    ctx.postMessage({ id: e.data.id, ok: false, error: err instanceof Error ? err.message : String(err) })
  }
}
