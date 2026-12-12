import { describe, expect, it } from 'vitest'
import { diffText } from '../src/lib/diff'

const segments = new Intl.Segmenter('zh', { granularity: 'grapheme' })
const split = (s: string) => Array.from(segments.segment(s), (part) => part.segment)

// A small independent dynamic program checks the minimum insertion/deletion cost.
function editDistance(a: string[], b: string[]) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 0; i < a.length; i++) {
    const next = [i + 1]
    for (let j = 0; j < b.length; j++) {
      next.push(a[i] === b[j] ? row[j] : 1 + Math.min(row[j + 1], next[j]))
    }
    row = next
  }
  return row[b.length]
}

describe('diffText', () => {
  it('handles empty and identical inputs without empty runs', () => {
    expect(diffText('', '')).toEqual([])
    expect(diffText('', '新')).toEqual([{ type: 'add', text: '新' }])
    expect(diffText('旧', '')).toEqual([{ type: 'remove', text: '旧' }])
    expect(diffText('🪐', '🪐')).toEqual([{ type: 'same', text: '🪐' }])
  })

  it('highlights small changes inside Chinese and English words', () => {
    expect(diffText('机器学习：color', '深度学习：colour')).toEqual([
      { type: 'remove', text: '机器' },
      { type: 'add', text: '深度' },
      { type: 'same', text: '学习：colo' },
      { type: 'add', text: 'u' },
      { type: 'same', text: 'r' },
    ])
  })

  it.each([
    ['👩🏽‍💻', '👩🏽‍🚀'],
    ['🇨🇳', '🇨🇦'],
    ['e\u0301', 'e\u0300'],
    ['\r\n', '\n'],
    ['👋', '👋🏾'],
    ['\ud83d', '🚀'],
  ])('keeps %s and %s whole and preserves exact code units', (from, to) => {
    expect(diffText('a' + from + 'b', 'a' + to + 'b')).toEqual([
      { type: 'same', text: 'a' },
      { type: 'remove', text: from },
      { type: 'add', text: to },
      { type: 'same', text: 'b' },
    ])
  })

  it('preserves both sides of seeded random edits with minimal cost', () => {
    let seed = 12345
    const random = (n: number) => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      return Math.floor((seed * n) / 2 ** 32)
    }
    const alphabet = ['a', 'x', 'a', '学', '😊', '💡', '\r', '\n', ' ', 'e\u0301', '👩🏽‍🚀']
    const sample = () =>
      Array.from({ length: random(22) }, () => alphabet[random(alphabet.length)]).join('')
    for (let trial = 0; trial < 300; trial++) {
      const before = sample()
      const after = sample()
      const runs = diffText(before, after)
      const restored = (excluded: string) =>
        runs
          .filter((r) => r.type !== excluded)
          .map((r) => r.text)
          .join('')
      expect(restored('add')).toBe(before)
      expect(restored('remove')).toBe(after)
      expect(runs.every((r, i) => r.text && runs[i - 1]?.type !== r.type)).toBe(true)
      const cost = runs.reduce((n, r) => n + (r.type === 'same' ? 0 : split(r.text).length), 0)
      expect(cost).toBe(editDistance(split(before), split(after)))
    }
  })

  it('keeps a large matching code block between two small edits', () => {
    const code = '\n  function greet() { return "你好！" }\n'.repeat(300)
    expect(diffText('a' + code + 'b', 'c' + code + 'd')).toContainEqual({
      type: 'same',
      text: code,
    })
  })

  it('falls back to a single replacement for major rewrites', () => {
    const a = '甲'.repeat(10_000)
    const b = '乙'.repeat(10_000)
    expect(diffText('(' + a + ')', '(' + b + ')')).toEqual([
      { type: 'same', text: '(' },
      { type: 'remove', text: a },
      { type: 'add', text: b },
      { type: 'same', text: ')' },
    ])
  })
})
