import { describe, it, expect } from 'vitest'
import { chars, byteLength, usage, dollar, distribution, readHex, limit } from '../src/lib/data.ts'
import { csv, readText } from '../src/lib/files.ts'

describe('browser metrics', () => {
  it('counts code points separately from UTF-16 units and UTF-8 bytes', () => {
    const s = '汉😊'
    expect([s.length, chars(s), byteLength(s)]).toEqual([3, 2, 7])
  })
  it.each([
    [0, 100, '0%'],
    [1, 128000, '<0.01%'],
    [999999, 1e6, '<100%'],
    [1, 1, '100%'],
    [1000001, 1e6, '>100%'],
    [11, 10, '110%'],
  ] as const)('shows %d/%d correctly around budget boundaries', (count, budget, value) =>
    expect(usage(count, budget)).toBe(value),
  )
  it('displays small fees, including the zero price case', () => {
    expect(dollar(1, 0)).toBe('$0.00')
    expect(dollar(1, 0.5)).toBe('<$0.000001')
    expect(dollar(60, 2.5)).toBe('$0.00015')
    expect(dollar(1_000_000, 2.5)).toBe('$2.50')
  })
  it('includes lengths of eight and above in the final bucket', () => {
    expect(distribution([1, 2, 2, 8, 14].map((n) => ({ bytes: Array(n).fill(32) })))).toEqual([
      1, 2, 0, 0, 0, 0, 0, 2,
    ])
    expect(readHex([1, 10, 255])).toBe('01 0A FF')
  })
})

describe('local files', () => {
  it('reads UTF-8 byte-for-byte with BOM, CRLF & emoji', async () => {
    const text = '\uFEFFHello\r\n🎉\t'
    expect(await readText(new File([text], 'demo.md'))).toBe(text)
  })
  it('rejects invalid UTF-8, control codes and oversized inputs', async () => {
    for (const value of [new Uint8Array([0xfa]), '\u0000', '\u001b', 'a'.repeat(limit + 1)]) {
      await expect(readText(new File([value], 'invalid'))).rejects.toThrow()
    }
  })
  it('keeps quotes, comma and newline and escapes formula-like text', () => {
    expect(csv([['=12+3', '  @foo', '\tX', 'a,"b\n', -3]])).toBe(
      '\uFEFF"\'=12+3","\'  @foo","\'\tX","a,""b\n",-3',
    )
  })
})
