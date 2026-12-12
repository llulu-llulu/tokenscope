import { useEffect, useState } from 'react'
import { analyze } from './engine/client'
import type { Analysis, Encoding } from './engine/types'

type Result = { text: string; encoding: Encoding; limit: number; data?: Analysis; error?: string }
export function useAnalysis(text: string, encoding: Encoding, limit = 0) {
  const [result, setResult] = useState<Result>()
  const [tries, setTries] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const timer = setTimeout(
      async () => {
        try {
          const data = await analyze(text, encoding, limit, signal)
          if (!signal.aborted) setResult({ text, encoding, limit, data })
        } catch {
          if (!signal.aborted)
            setResult({ text, encoding, limit, error: '无法运行分词引擎，请检查资源是否加载成功。' })
        }
      },
      text ? 120 : 0,
    )
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [text, encoding, limit, tries])
  const current =
    result?.text === text && result.encoding === encoding && result.limit === limit ? result : undefined
  return {
    data: current?.data,
    error: current?.error,
    retry: () => {
      setResult(undefined)
      setTries((n) => n + 1)
    },
  }
}
