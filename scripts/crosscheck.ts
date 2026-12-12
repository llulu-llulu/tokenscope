import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { analyzeDirect } from '../src/engine/direct.ts'
import type { Encoding } from '../src/engine/types.ts'
import { examples, beforeDemo, afterDemo, encodings } from '../src/lib/data.ts'

type Reference = { label: string; text: string } & Record<Encoding, { ids: number[]; bytes: number[][] }>

const config = JSON.stringify({ encodings, examples: { ...examples, beforeDemo, afterDemo } })
const rows = execFileSync(
  process.env.PYTHON || 'python3',
  ['-X', 'utf8', 'scripts/reference.py', config],
  {
    timeout: 60000,
    maxBuffer: 32 * 1024 * 1024,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  },
)
  .trim()
  .split('\n')
  .map((line): Reference => JSON.parse(line))

for (const name of encodings) {
  let pages = 0
  let tokens = 0
  for (const [i, row] of rows.entries()) {
    const { text, label } = row
    const { ids, bytes } = row[name]
    const context = name + ' / ' + label
    const histogram = Array<number>(8).fill(0)
    // Decode byte fragments incrementally, independently from the web engine.
    const decoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true })
    let end = 0
    const expected = ids.map((id, index) => {
      const start = end
      const raw = bytes[index]
      end += decoder.decode(Uint8Array.from(raw), { stream: true }).length
      histogram[Math.min(raw.length, 8) - 1]++
      return { id, text: text.slice(start, end), start, end, bytes: raw }
    })
    assert.equal(decoder.decode(), '', context)
    assert.equal(end, text.length, context)
    assert.equal((await analyzeDirect(text, name, 0)).count, ids.length, context)
    const size = ids.length > 1000 ? 2024 : 1 + (i % 28)
    for (let offset = 0; offset <= ids.length; offset += size) {
      const page = await analyzeDirect(text, name, size, offset)
      assert.deepEqual(
        page.tokens,
        expected.slice(offset, offset + size),
        context + ' / offset ' + offset,
      )
      assert.deepEqual(page.histogram, histogram, context)
      assert.equal(page.truncated, page.tokens.length < ids.length, context)
      assert.equal(page.count, ids.length, context)
      pages++
      tokens += page.tokens.length
    }
  }
  console.log(name, '·', rows.length, '个样本 ·', pages, '页 ·', tokens, '个 Token 全部吻合')
}
