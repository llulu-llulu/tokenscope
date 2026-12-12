import type { Analysis } from '../engine/types'

export type Fit = { text: string; count: number }
type Lookup = (value: string, limit: number, offset: number) => Promise<Analysis>

/**
 * Use the end of the last affordable token as an initial cut. A prefix can tokenize
 * differently when separated from its suffix. Recount it and shrink as needed,
 * without assuming that prefix token counts are monotonic.
 */
export async function fitPrefix(text: string, budget: number, lookup: Lookup): Promise<Fit> {
  if (!Number.isSafeInteger(budget) || budget < 0) throw new RangeError('输入预算无效')
  if (!budget || !text) return { text: '', count: 0 }
  const last = await lookup(text, 1, budget - 1)
  if (last.count <= budget) return { text, count: last.count }
  const clusters = new Intl.Segmenter('zh', { granularity: 'grapheme' }).segment(text)
  let end = last.tokens[0].end
  for (let n = 0; end > 0; n++) {
    end = clusters.containing(end)?.index ?? end
    if (end === 0) break
    const candidate = text.slice(0, end)
    const { count } = await lookup(candidate, 0, 0)
    if (count <= budget) return { text: candidate, count }
    // Only try a handful of one-grapheme adjustments before backing off faster.
    end = n < 4 ? end - 1 : Math.floor(end * 0.9)
  }
  return { text: '', count: 0 }
}
