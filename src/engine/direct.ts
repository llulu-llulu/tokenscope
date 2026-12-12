import { GptEncoding } from 'gpt-tokenizer/GptEncoding'
import type { Analysis, Encoding, Token } from './types.ts'

// The same rank table powers BPE and byte inspection. Keeping literal imports
// lets the bundler give each vocabulary its own lazy chunk.
const vocabularies = {
  o200k_base: () => import('gpt-tokenizer/bpeRanks/o200k_base'),
  cl100k_base: () => import('gpt-tokenizer/bpeRanks/cl100k_base'),
  p50k_base: () => import('gpt-tokenizer/bpeRanks/p50k_base'),
}

const cache = new Map<Encoding, GptEncoding>()
const plainText = { disallowedSpecial: new Set<string>() }
const encoder = new TextEncoder()

/** Run in a browser worker or Node. A limit of 0 skips token materialization. */
export async function analyzeDirect(text: string, encoding: Encoding, limit = 2000): Promise<Analysis> {
  if (text.length === 0) return { count: 0, tokens: [], truncated: false }

  const { default: ranks } = await vocabularies[encoding]()
  let tokenizer = cache.get(encoding)
  if (!tokenizer) {
    tokenizer = GptEncoding.getEncodingApi(encoding, () => ranks)
    cache.set(encoding, tokenizer)
  }

  let ids: number[]
  try {
    if (limit <= 0) {
      const count = tokenizer.countTokens(text, plainText)
      return { count, tokens: [], truncated: count > 0 }
    }
    ids = tokenizer.encode(text, plainText)
  } finally {
    // Keep the vocabulary warm without caching fragments of past documents.
    tokenizer.clearMergeCache()
  }

  const tokens: Token[] = []
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true })
  let end = 0
  const visible = Math.min(ids.length, Math.floor(limit))
  for (let i = 0; i < visible; i++) {
    const id = ids[i]
    const rank = ranks[id]
    const bytes = typeof rank === 'string' ? encoder.encode(rank) : Uint8Array.from(rank)
    const start = end
    // Stream across token boundaries to avoid emitting U+FFFD for byte
    // fragments. Slice the source so even unpaired surrogates are preserved.
    end += decoder.decode(bytes, { stream: true }).length
    tokens.push({ id, text: text.slice(start, end), bytes: Array.from(bytes), start, end })
  }
  return { count: ids.length, tokens, truncated: tokens.length < ids.length }
}
