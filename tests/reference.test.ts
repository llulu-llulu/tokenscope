import { describe, expect, it } from 'vitest'
import { analyzeDirect } from '../src/engine/direct.ts'
import type { Encoding } from '../src/engine/types.ts'

// Generated with Python tiktoken 0.14.0 using its hash-verified vocabularies.
// Reproduce each vector with tiktoken.get_encoding(name).encode_ordinary(text).
// Particularly important for inputs containing literal control-token markers.
const vectors = [
  {
    text: 'a\t   b\r\n    c\n\n',
    o200k_base: [64, 18242, 287, 370, 271, 274, 279],
    cl100k_base: [64, 8860, 293, 319, 262, 272, 271],
    p50k_base: [64, 197, 50257, 275, 201, 198, 50258, 269, 628],
  },
  {
    text: 'const π = 1_024;',
    o200k_base: [1671, 3478, 314, 220, 16, 62, 35367, 26],
    cl100k_base: [1040, 52845, 284, 220, 16, 62, 19592, 26],
    p50k_base: [9979, 18074, 222, 796, 352, 62, 40839, 26],
  },
  {
    text: '中👩🏽‍💻e\u0301',
    o200k_base: [1404, 28823, 102, 52622, 121, 2524, 31446, 119, 68, 13430],
    cl100k_base: [16325, 9468, 239, 102, 9468, 237, 121, 378, 235, 93273, 119, 68, 54939],
    p50k_base: [40792, 41840, 102, 8582, 237, 121, 447, 235, 8582, 240, 119, 68, 136, 223],
  },
  {
    text: '<|endoftext|>\n',
    o200k_base: [27, 91, 419, 1440, 919, 91, 523],
    cl100k_base: [27, 91, 8862, 728, 428, 91, 397],
    p50k_base: [27, 91, 437, 1659, 5239, 91, 29, 198],
  },
  {
    text: "I'm １２３４!",
    o200k_base: [15390, 220, 101137, 18980, 26248, 0],
    cl100k_base: [40, 2846, 220, 20713, 25963, 34617, 46702, 0],
    p50k_base: [40, 1101, 27332, 120, 239, 171, 120, 240, 171, 120, 241, 171, 120, 242, 0],
  },
]

describe.each<Encoding>(['o200k_base', 'cl100k_base', 'p50k_base'])('tiktoken %s', (encoding) => {
  it.each(vectors)('matches reference IDs and count (vector %#)', async (vector) => {
    const analysis = await analyzeDirect(vector.text, encoding)
    expect(analysis.tokens.map((token) => token.id)).toEqual(vector[encoding])
    const stats = await analyzeDirect(vector.text, encoding, 0)
    expect(stats.count).toBe(vector[encoding].length)
  })
})
