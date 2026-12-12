export type Change = { type: 'same' | 'add' | 'remove'; text: string }

const graphemes =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'grapheme' }) : null
const MAX_EDITS = 1024
const MAX_MATCH_STEPS = 1_000_000

function append(runs: Change[], type: Change['type'], text: string) {
  if (!text) return
  const last = runs.at(-1)
  if (last?.type === type) last.text += text
  else runs.push({ type, text })
}

// In a Myers frontier, slot i at depth d represents diagonal x - y = 2i - d.
// An insertion comes from slot i, a deletion from i - 1. Break ties consistently
// in both the forward search and the backtrack.
function inserts(previous: Int32Array, i: number) {
  return i === 0 || (i < previous.length && previous[i] > previous[i - 1])
}

function backtrack(a: string[], b: string[], trace: Int32Array[]) {
  const reversed: Change[] = []
  let x = a.length
  let y = b.length
  for (let d = trace.length; d > 0; d--) {
    const previous = trace[d - 1]
    const i = (x - y + d) / 2
    const add = inserts(previous, i)
    const prevX = previous[add ? i : i - 1]
    const prevY = prevX - (x - y) + (add ? -1 : 1)
    const matchedFrom = add ? prevX : prevX + 1
    if (matchedFrom < x) {
      reversed.push({ type: 'same', text: a.slice(matchedFrom, x).join('') })
    }
    reversed.push(add ? { type: 'add', text: b[prevY] } : { type: 'remove', text: a[prevX] })
    x = prevX
    y = prevY
  }
  return reversed.reverse()
}

// Common ends have already been removed. Bound both the triangular trace
// (~2 MiB maximum) and work spent following diagonals in repetitive inputs.
function shortestEdit(a: string[], b: string[]) {
  if (!a.length || !b.length || Math.abs(a.length - b.length) > MAX_EDITS) return
  const trace: Int32Array[] = [new Int32Array([0])]
  let matches = 0
  for (let d = 1; d <= MAX_EDITS; d++) {
    const previous = trace[d - 1]
    const row = new Int32Array(d + 1)
    for (let i = 0; i <= d; i++) {
      let x = inserts(previous, i) ? previous[i] : previous[i - 1] + 1
      let y = x - (2 * i - d)
      while (x < a.length && y < b.length && a[x] === b[y]) {
        if (++matches > MAX_MATCH_STEPS) return
        x++
        y++
      }
      if (x === a.length && y === b.length) return backtrack(a, b, trace)
      row[i] = x
    }
    trace.push(row)
  }
}

/** Compare user-visible characters, preserving the exact source on both sides. */
export function diffText(before: string, after: string): Change[] {
  if (before === after) return before ? [{ type: 'same', text: before }] : []
  if (!before) return [{ type: 'add', text: after }]
  if (!after) return [{ type: 'remove', text: before }]
  // Without grapheme support, avoid highlighting part of a user-visible character.
  if (!graphemes)
    return [
      { type: 'remove', text: before },
      { type: 'add', text: after },
    ]

  const a = Array.from(graphemes.segment(before), (part) => part.segment)
  const b = Array.from(graphemes.segment(after), (part) => part.segment)
  const min = Math.min(a.length, b.length)
  let start = 0
  let end = 0
  while (start < min && a[start] === b[start]) start++
  while (start + end < min && a.at(-end - 1) === b.at(-end - 1)) end++

  const left = a.slice(start, a.length - end)
  const right = b.slice(start, b.length - end)
  const edits = shortestEdit(left, right)
  const runs: Change[] = []
  append(runs, 'same', a.slice(0, start).join(''))
  if (edits) {
    for (const { type, text } of edits) append(runs, type, text)
  } else {
    // For large rewrites show the entire changed middle as one replacement.
    append(runs, 'remove', left.join(''))
    append(runs, 'add', right.join(''))
  }
  append(runs, 'same', a.slice(a.length - end).join(''))
  return runs
}
