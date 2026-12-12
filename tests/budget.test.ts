import { describe, it, expect } from 'vitest'
import { usage, encodings } from '../src/lib/data'
import { analyzeDirect } from '../src/engine/direct'
import { fitPrefix } from '../src/lib/fit'
import { makeSettings, readPreferences } from '../src/lib/settings'

it('accepts old settings and always recomputes the available input budget', () => {
  expect(readPreferences('{"budget":42,"price":0,"dark":true}')).toEqual({
    settings: { budget: 42, inputBudget: 42, reserve: 0, price: 0 },
    dark: true,
  })
  expect(
    readPreferences('{"budget":42,"reserve":41,"inputBudget":17,"price":0}').settings.inputBudget,
  ).toBe(1)
  expect(readPreferences('{"budget":42,"reserve":43,"price":0}')).toEqual(readPreferences(null))
  expect(readPreferences('this is not JSON')).toEqual(readPreferences(null))
})
it.each([
  [1, 2, 1],
  [0, 0, 0],
  [NaN, 0, 1],
  [2, -1, 1],
  [5, 0.5, 1],
  [1, 0, Infinity],
  [1, 0, -1],
])('rejects invalid settings %s,%s,%s', (b, r, p) => {
  expect(() => makeSettings(b, r, p)).toThrow(RangeError)
})
it('handles a fully reserved context without NaN or Infinity', () => {
  expect(makeSettings(5, 5, 0).inputBudget).toBe(0)
  expect(usage(0, 0)).toBe('0%')
  expect(usage(2, 0)).toBe('已超限')
})
describe.each(encodings)('budget fit %s', (encoding) => {
  const lookup = (text: string, limit: number, offset: number) =>
    analyzeDirect(text, encoding, limit, offset)
  it.each(['Hello, world!', 'e\u0301 飞行员👩🏽‍🚀!', '🙂🏳️‍🌈🇨🇳', '\r\n☕️  123456789', 'a\uFEFFb\t🌍'])(
    'returns only verified whole graphemes for %s',
    async (text) => {
      const full = await lookup(text, 0, 0)
      const ends = [
        0,
        ...Array.from(new Intl.Segmenter().segment(text), (s) => s.index + s.segment.length),
      ]
      for (let n = 0; n <= full.count + 1; n++) {
        const result = await fitPrefix(text, n, lookup)
        expect(ends).toContain(result.text.length)
        expect(text.startsWith(result.text)).toBe(true)
        expect(result.count).toBeLessThanOrEqual(n)
        expect((await lookup(result.text, 0, 0)).count).toBe(result.count)
        if (n >= full.count) expect(result.text).toBe(text)
      }
    },
  )
  it('can cut beyond the first token page', async () => {
    const result = await fitPrefix('Hello, world!'.repeat(1000), 2001, lookup)
    expect(result).toEqual({ text: 'Hello, world!'.repeat(500) + 'Hello', count: 2001 })
  })
})
