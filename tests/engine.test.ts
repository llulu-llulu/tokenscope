import { afterEach, describe, expect, it, vi } from 'vitest'
import { analyzeDirect } from '../src/engine/direct.ts'
import type { AnalyzeResponse, Encoding } from '../src/engine/types.ts'

const fixtures = [
  ['o200k_base', [13225, 11, 2375, 0], [177519, 979, 28428, 3393]],
  ['cl100k_base', [9906, 11, 1917, 0], [57668, 53901, 3922, 3574, 244, 98220, 6447]],
  [
    'p50k_base',
    [15496, 11, 995, 0],
    [19526, 254, 25001, 121, 171, 120, 234, 10310, 244, 45911, 234, 171, 120, 223],
  ],
] satisfies [Encoding, number[], number[]][]

describe.each(fixtures)('%s', (encoding, english, chinese) => {
  it('uses the actual vocabulary for both languages', async () => {
    const ids = async (text: string) => (await analyzeDirect(text, encoding)).tokens.map(({ id }) => id)
    expect(await ids('Hello, world!')).toEqual(english)
    expect(await ids('你好，世界！')).toEqual(chinese)
  })

  it('treats special markers as ordinary pasted text', async () => {
    const text = '<|endoftext|>'
    const { count, tokens } = await analyzeDirect(text, encoding)
    expect(count).toBe(7)
    expect(tokens.map((token) => token.text).join('')).toBe(text)
    expect((await analyzeDirect(text, encoding, 0)).count).toBe(count)
  })

  it('preserves BOMs, grapheme clusters, whitespace and unpaired surrogates', async () => {
    const text = '\ufeffA👩🏽‍💻\r\n\t中 e\u0301 🐉\u0000 \ud800x\udc00'
    const { tokens } = await analyzeDirect(text, encoding)
    expect(tokens.map((token) => token.text).join('')).toBe(text)
    expect(tokens.flatMap((token) => token.bytes)).toEqual([...new TextEncoder().encode(text)])
    let offset = 0
    for (const token of tokens) {
      expect(token.start).toBe(offset)
      expect(text.slice(token.start, token.end)).toBe(token.text)
      offset = token.end
    }
    expect(offset).toBe(text.length)
  })

  it('keeps full counts when limited and skips materialization in count-only mode', async () => {
    const text = 'Hello, world!'.repeat(600)
    const preview = await analyzeDirect(text, encoding)
    expect(preview.count).toBe(2400)
    expect(preview.tokens).toHaveLength(2000)
    expect(preview.truncated).toBe(true)
    expect(await analyzeDirect(text, encoding, 0)).toEqual({
      count: 2400,
      tokens: [],
      truncated: true,
    })
    expect(await analyzeDirect('', encoding, 0)).toEqual({
      count: 0,
      tokens: [],
      truncated: false,
    })
  })

  it('keeps absolute UTF-16 ranges and full byte frequencies on every page', async () => {
    const text = '\ufeffusing\r\n\t 👩🏽‍💻안녕하세요 你好 e\u0301 ☕️ 🇨🇳 🐉\ud800x\udc00\n                end'
    const full = await analyzeDirect(text, encoding, Infinity)
    const histogram = Array<number>(8).fill(0)
    const decoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true })
    let end = 0
    for (const token of full.tokens) {
      histogram[Math.min(8, token.bytes.length) - 1]++
      const start = end
      end += decoder.decode(Uint8Array.from(token.bytes), { stream: true }).length
      expect(token).toMatchObject({ start, end, text: text.slice(start, end) })
    }
    expect(end).toBe(text.length)
    expect(histogram[7]).toBeGreaterThan(0)
    expect(full.histogram).toEqual(histogram)
    expect(full.truncated).toBe(false)
    for (const size of [1, 3, 11]) {
      for (let offset = 0; offset < full.count; offset += size) {
        const page = await analyzeDirect(text, encoding, size, offset)
        expect(page).toEqual({
          count: full.count,
          tokens: full.tokens.slice(offset, offset + size),
          histogram,
          truncated: true,
        })
      }
    }
  })

  it('allows empty, oversized, negative and out-of-range pages', async () => {
    expect(await analyzeDirect('', encoding, 2, 15)).toEqual({
      count: 0,
      tokens: [],
      histogram: Array(8).fill(0),
      truncated: false,
    })
    const text = 'Hello, world!'
    const full = await analyzeDirect(text, encoding)
    expect(await analyzeDirect(text, encoding, 100, -10)).toEqual(full)
    expect(await analyzeDirect(text, encoding, Infinity, 1)).toEqual({
      ...full,
      tokens: full.tokens.slice(1),
      truncated: true,
    })
    for (const offset of [full.count, full.count + 1000]) {
      expect(await analyzeDirect(text, encoding, 50, offset)).toEqual({
        ...full,
        tokens: [],
        truncated: true,
      })
    }
  })
})

it('assigns a split four-byte character to the token that completes it', async () => {
  const result = await analyzeDirect('🙂', 'cl100k_base')
  expect(result.tokens).toEqual([
    { id: 9468, text: '', bytes: [240, 159], start: 0, end: 0 },
    { id: 19044, text: '🙂', bytes: [153, 130], start: 0, end: 2 },
  ])
  const partial = await analyzeDirect('🙂', 'cl100k_base', 1)
  expect(partial).toEqual({
    count: 2,
    tokens: result.tokens.slice(0, 1),
    histogram: [0, 2, 0, 0, 0, 0, 0, 0],
    truncated: true,
  })
  const second = await analyzeDirect('🙂', 'cl100k_base', 1, 1)
  expect(second).toEqual({ ...partial, tokens: result.tokens.slice(1) })
})

describe('worker client', () => {
  class TestWorker {
    static instances: TestWorker[] = []
    postMessage = vi.fn()
    terminate = vi.fn()
    onmessage?: (event: { data: AnalyzeResponse }) => void
    constructor() {
      TestWorker.instances.push(this)
    }
  }
  const result = { count: 1, tokens: [], truncated: true }

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
    TestWorker.instances.length = 0
  })

  it('forwards page offsets and handles empty documents without starting a worker', async () => {
    vi.stubGlobal('Worker', TestWorker)
    const { analyze } = await import('../src/engine/client.ts')
    expect(await analyze('', 'cl100k_base')).toEqual(await analyzeDirect('', 'cl100k_base'))
    expect(TestWorker.instances).toHaveLength(0)
    const response = analyze('🙂', 'cl100k_base', 1, undefined, 1)
    const worker = TestWorker.instances[0]
    expect(worker.postMessage).toHaveBeenCalledWith({
      text: '🙂',
      encoding: 'cl100k_base',
      limit: 1,
      offset: 1,
    })
    const page = await analyzeDirect('🙂', 'cl100k_base', 1, 1)
    worker.onmessage?.({ data: { result: page } })
    await expect(response).resolves.toEqual(page)
  })

  it('discards cancelled work before transferring a queued input', async () => {
    vi.stubGlobal('Worker', TestWorker)
    const { analyze } = await import('../src/engine/client.ts')
    const controller = new AbortController()
    const first = analyze('a', 'o200k_base', 0)
    const second = analyze('b', 'o200k_base', 0, controller.signal)
    controller.abort()
    await expect(second).rejects.toMatchObject({ name: 'AbortError' })
    const worker = TestWorker.instances[0]
    worker.onmessage?.({ data: { result } })
    await expect(first).resolves.toEqual(result)
    expect(worker.postMessage).toHaveBeenCalledTimes(1)
    expect(worker.terminate).not.toHaveBeenCalled()
  })

  it('interrupts long jobs and resumes the queue on a fresh worker', async () => {
    vi.stubGlobal('Worker', TestWorker)
    const { analyze } = await import('../src/engine/client.ts')
    const controller = new AbortController()
    const first = analyze('a'.repeat(100000), 'cl100k_base', 0, controller.signal)
    const second = analyze('b', 'cl100k_base', 0)
    controller.abort()
    await expect(first).rejects.toMatchObject({ name: 'AbortError' })
    expect(TestWorker.instances[0].terminate).toHaveBeenCalledTimes(1)
    TestWorker.instances[1].onmessage?.({ data: { result } })
    await expect(second).resolves.toEqual(result)
  })
})
