export type Encoding = 'o200k_base' | 'cl100k_base' | 'p50k_base'

export interface Token {
  id: number
  /** Text completed by this token. May be empty when its bytes end mid-character. */
  text: string
  /** Raw bytes from the vocabulary, including any fragments of UTF-8 characters. */
  bytes: number[]
  /** Half-open UTF-16 range, suitable for text.slice(start, end). */
  start: number
  end: number
}

export interface Analysis {
  /** Always the full count, even when the display has been limited. */
  count: number
  tokens: Token[]
  /** All tokens grouped by UTF-8 byte length (1–7, then 8+). Omitted in count-only mode. */
  histogram?: number[]
  /** True whenever the returned page does not contain every token. */
  truncated: boolean
}

export interface AnalyzeRequest {
  text: string
  encoding: Encoding
  limit: number
  offset: number
}

export type AnalyzeResponse = { result: Analysis } | { error: string }
