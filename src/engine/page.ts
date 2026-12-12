import type { Analysis, Token } from './types.ts'

const bins = 8

export function emptyAnalysis(limit: number): Analysis {
  const result: Analysis = { count: 0, tokens: [], truncated: false }
  if (limit > 0) result.histogram = Array<number>(bins).fill(0)
  return result
}

// Unpaired surrogates are encoded as U+FFFD (three bytes, one UTF-16 unit).
function utf8Width(text: string, index: number): number {
  const cp = text.codePointAt(index)!
  return cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4
}

// String ranks always contain complete characters. Avoid allocating encoded
// buffers for off-page tokens and stop once we reach the overflow bucket.
function bucket(rank: string | number[]): number {
  if (rank.length >= bins) return bins
  if (typeof rank !== 'string') return rank.length
  let bytes = 0
  for (let i = 0; i < rank.length;) {
    const width = utf8Width(rank, i)
    bytes += width
    if (bytes >= bins) return bins
    i += width === 4 ? 2 : 1
  }
  return bytes
}

export function readPage(
  text: string,
  ids: number[],
  ranks: (string | number[])[],
  limit: number,
  offset: number,
): Analysis {
  const first = Math.max(0, Math.floor(offset) || 0)
  const stop = first + Math.floor(limit)
  const tokens: Token[] = []
  const histogram = Array<number>(bins).fill(0)
  const encoder = new TextEncoder()
  let end = 0
  let pendingBytes = 0

  for (let i = 0; i < ids.length; i++) {
    const id = ids[i]
    const rank = ranks[id]
    histogram[bucket(rank) - 1]++
    if (i >= stop || first >= ids.length) continue

    const start = end
    if (typeof rank === 'string') {
      end += rank.length
    } else {
      // Raw byte ranks may span a page boundary. Assign each character to
      // the token containing its final byte, tracking the original UTF-16 index.
      pendingBytes += rank.length
      while (pendingBytes > 0) {
        const width = utf8Width(text, end)
        if (pendingBytes < width) break
        pendingBytes -= width
        end += width === 4 ? 2 : 1
      }
    }
    if (i < first) continue
    const bytes = typeof rank === 'string' ? Array.from(encoder.encode(rank)) : rank.slice()
    tokens.push({ id, text: text.slice(start, end), bytes, start, end })
  }
  return { count: ids.length, tokens, histogram, truncated: tokens.length < ids.length }
}
