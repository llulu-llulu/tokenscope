import { analyzeDirect } from './direct.ts'
import type { AnalyzeRequest, AnalyzeResponse } from './types.ts'

const scope = self as unknown as DedicatedWorkerGlobalScope

scope.onmessage = async ({ data }: MessageEvent<AnalyzeRequest>) => {
  const { text, encoding, limit, offset } = data
  try {
    const result = await analyzeDirect(text, encoding, limit, offset)
    scope.postMessage({ result } satisfies AnalyzeResponse)
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : String(cause)
    scope.postMessage({ error } satisfies AnalyzeResponse)
  }
}
