import { describe, expect, it } from 'vitest'
import { compactJson } from '../src/lib/compact'

describe('compactJson', () => {
  it('removes only structural whitespace, including CRLF and tabs', () => {
    const input = ' \t{\r\n "a  b" : [  true , false , null , {"key": " A  B "} ] \r\n}\n'
    expect(compactJson(input)).toBe('{"a  b":[true,false,null,{"key":" A  B "}]}')
  })

  it('retains original spelling, key order, duplicate keys, and exact numeric lexemes', () => {
    const input = '{ "2" : 1e+20, "1": -0, "2": 9007199254740993, "n": 1.2300E-9, "n": 1e999 }'
    expect(compactJson(input)).toBe('{"2":1e+20,"1":-0,"2":9007199254740993,"n":1.2300E-9,"n":1e999}')
  })

  it('does not normalize escape spellings or Unicode', () => {
    const raw = '"\\u0020  \\uD83D\\uDE00\\/笔记 \\n\\t  \\uD800 \u00a0\u2028 👋🏾"'
    expect(compactJson('  [ ' + raw + ', "\\u4E2D" ] \n')).toBe('[' + raw + ',"\\u4E2D"]')
  })

  it('recognizes escaped quotes and runs of backslashes', () => {
    const cases = ['say "hello   world" ', 'a\\', 'x\\"   y', '\\\\', '\\\\\\', '  { } [ ] \t \r\n  ']
    const compact = compactJson(JSON.stringify(cases, null, 4))
    expect(compact).toBe(JSON.stringify(cases))
    expect(compactJson(compact!)).toBe(compact)
  })

  it.each(['true', 'false', 'null', '"  "', '1e-10', '-0', '[]', '{}'])(
    'accepts a top-level %s',
    (value) => {
      expect(compactJson('\n\t' + value + '  ')).toBe(value)
    },
  )

  it.each([
    '',
    ' \n',
    '[1,]',
    '{"key": }',
    '1 2',
    '01',
    'true false',
    '"a\tb"',
    '/* comment */ {}',
    '{"secret": "private data",}',
    'null\u00a0',
    '["unterminated]',
    'NaN',
    '1e+',
  ])('rejects malformed input before removing whitespace, case %#', (input) => {
    expect(compactJson(input)).toBeNull()
  })

  it('handles deep nesting without recursive traversal', () => {
    const input = '[ '.repeat(10_000) + '0' + ' ]'.repeat(10_000)
    expect(compactJson(input)).toBe('['.repeat(10_000) + '0' + ']'.repeat(10_000))
  })
})
