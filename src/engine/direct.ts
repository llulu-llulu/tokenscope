import { GptEncoding } from 'gpt-tokenizer/GptEncoding'
import { emptyAnalysis, readPage } from './page.ts'
import type { Analysis, Encoding } from './types.ts'

// The same rank table powers BPE and byte inspection. Keeping literal imports
// lets the bundler give each vocabulary its own lazy chunk.
const vocabularies = {
  o200k_base: () => import('gpt-tokenizer/bpeRanks/o200k_base'),
  cl100k_base: () => import('gpt-tokenizer/bpeRanks/cl100k_base'),
  p50k_base: () => import('gpt-tokenizer/bpeRanks/p50k_base'),
}

const cache = new Map<Encoding, GptEncoding>()
const plainText = { disallowedSpecial: new Set<string>() }

/** Offset is a zero-based token index. A limit of 0 skips the histogram and token materialization. */
export async function analyzeDirect(
  text: string,
  encoding: Encoding,
  limit = 2000,
  offset = 0,
): Promise<Analysis> {
  if (text.length === 0) return emptyAnalysis(limit)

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

  return readPage(text, ids, ranks, limit, offset)
}
