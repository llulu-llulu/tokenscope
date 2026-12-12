import { expect, it } from 'vitest'
import { prepareTextarea } from '../src/lib/selection'

it.each(['', '字🙂\nB', '\r\n', '\r\r\n\n\r', '\r\nA\r\n🙂\rB\n\r\n'])(
  'maps every displayed selection back to the original UTF-16 range for %j',
  (source) => {
    const field = prepareTextarea(source)
    const units = source.match(/\r\n|[\s\S]/g) ?? []
    expect(field.value).toBe(source.replaceAll('\r\n', '\n').replaceAll('\r', '\n'))
    for (let start = 0; start <= field.value.length; start++) {
      for (let end = start; end <= field.value.length; end++) {
        expect(field.slice(start, end)).toBe(units.slice(start, end).join(''))
      }
    }
  },
)

it('resolves the final CRLF and a full selection at the editor limit', () => {
  const source = '\r\n'.repeat(50_000)
  const field = prepareTextarea(source)
  expect(field.slice(49_999, 50_000)).toBe('\r\n')
  expect(field.slice(0, field.value.length)).toBe(source)
})
