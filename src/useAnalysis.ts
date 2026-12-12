import { useEffect, useState } from 'react'
import { analyze } from './engine/client'
import type { Analysis, Encoding } from './engine/types'

type Result = {
  text: string
  encoding: Encoding
  limit: number
  offset: number
  data?: Analysis
  error?: string
}
export function useAnalysis(text: string, encoding: Encoding, limit = 0, offset = 0) {
  const [result, setResult] = useState<Result>()
  const [tries, setTries] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const timer = setTimeout(
      async () => {
        try {
          const data = await analyze(text, encoding, limit, signal, offset)
          if (!signal.aborted) setResult({ text, encoding, limit, offset, data })
        } catch {
          if (!signal.aborted)
            setResult({
              text,
              encoding,
              limit,
              offset,
              error: '无法运行分词引擎，请检查资源是否加载成功。',
            })
        }
      },
      text && !offset ? 120 : 0,
    )
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [text, encoding, limit, offset, tries])
  const current =
    result?.text === text &&
    result.encoding === encoding &&
    result.limit === limit &&
    result.offset === offset
      ? result
      : undefined
  return {
    data: current?.data,
    // Reserve the same amount of space for the budget controls while re-counting.
    lastCount: result?.data?.count,
    error: current?.error,
    retry: () => {
      setResult(undefined)
      setTries((n) => n + 1)
    },
  }
}
