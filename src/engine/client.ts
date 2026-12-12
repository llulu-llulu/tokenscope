import type { Analysis, AnalyzeRequest, AnalyzeResponse, Encoding } from './types.ts'
import { emptyAnalysis } from './page.ts'
import TokenizerWorker from './worker.ts?worker'

interface Job {
  request: AnalyzeRequest
  resolve: (result: Analysis) => void
  reject: (error: unknown) => void
  detach: () => void
}

let worker: Worker | undefined
let current: Job | undefined
const pending = new Set<Job>()

function finish(job: Job, reset = false) {
  if (current !== job) return
  job.detach()
  if (worker) {
    worker.onmessage = null
    worker.onerror = null
  }
  if (reset) {
    worker?.terminate()
    worker = undefined
  }
  current = undefined
  runNext()
}

// Keep one copy of each dictionary. Queue on this side of the worker boundary
// so cancelled jobs never need to copy their inputs to the worker.
function runNext() {
  if (current) return
  const job = pending.values().next().value
  if (!job) return
  pending.delete(job)
  current = job
  try {
    worker ??= new TokenizerWorker()
    worker.onmessage = ({ data }: MessageEvent<AnalyzeResponse>) => {
      if ('error' in data) job.reject(new Error(data.error))
      else job.resolve(data.result)
      finish(job)
    }
    worker.onerror = (event) => {
      job.reject(new Error(event.message || 'Tokenizer worker failed'))
      finish(job, true)
    }
    worker.postMessage(job.request)
  } catch (error) {
    job.reject(error)
    finish(job, true)
  }
}

export function analyze(
  text: string,
  encoding: Encoding,
  limit = 2000,
  signal?: AbortSignal,
  offset = 0,
): Promise<Analysis> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted()
    if (text.length === 0) {
      resolve(emptyAnalysis(limit))
      return
    }

    const job: Job = {
      request: { text, encoding, limit, offset },
      resolve,
      reject,
      detach: () => signal?.removeEventListener('abort', abort),
    }
    function abort() {
      reject(signal?.reason)
      pending.delete(job)
      // Stop long synchronous BPE runs immediately. For tiny edits, ignore
      // the result and keep the worker warm during a burst of keystrokes.
      if (text.length >= 65536) finish(job, true)
    }
    signal?.addEventListener('abort', abort, { once: true })
    pending.add(job)
    runNext()
  })
}
