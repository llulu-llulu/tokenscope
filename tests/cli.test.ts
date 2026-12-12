import { Readable } from 'node:stream'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'

import { runCommand } from '../cli/command'

function run(args: string[], input: string | Buffer = '') {
  return runCommand(args, Readable.from([Buffer.from(input)]))
}

function fixture() {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'tokenscope-cli-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

it.each([
  ['o200k_base', 1],
  ['cl100k_base', 2],
  ['p50k_base', 4],
] as const)('counts UTF-8 stdin with %s and allows an exact budget', async (encoding, tokens) => {
  const result = await run(['-e', encoding, '-j', '-b', String(tokens)], '你好')
  expect(result.status).toBe(0)
  expect(JSON.parse(result.stdout)).toEqual({
    encoding,
    files: [{ path: '<stdin>', tokens, bytes: 6 }],
    totalTokens: tokens,
    totalBytes: 6,
    budget: tokens,
    overBudget: false,
    skipped: 0,
  })
})

it('deduplicates overlapping inputs, filters directory entries, and enforces the aggregate budget', async () => {
  const dir = fixture()
  const first = join(dir, 'prompt.md')
  writeFileSync(first, 'hello world')
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'src', 'b.ts'), 'hello')
  for (const name of ['.env', 'credentials.json', 'package-lock.json', 'bundle.min.js', 'logo.png']) {
    writeFileSync(join(dir, name), 'ignored')
  }
  writeFileSync(join(dir, 'binary.txt'), Buffer.from([0, 65]))
  writeFileSync(join(dir, 'bad.txt'), Buffer.from([0xff]))
  mkdirSync(join(dir, 'standalone'))
  writeFileSync(join(dir, 'standalone', 'TokenScope.html'), Buffer.alloc(1024 * 1024 + 1))
  mkdirSync(join(dir, 'node_modules'))
  writeFileSync(join(dir, 'node_modules', 'x.js'), 'ignored')
  const result = await run([dir, first, '--budget', '2', '--json'])
  expect(result.status).toBe(2)
  const report = JSON.parse(result.stdout)
  expect(report).toMatchObject({ totalTokens: 3, totalBytes: 16, skipped: 9, overBudget: true })
  expect(report.files.map(({ path }: { path: string }) => basename(path))).toEqual(['prompt.md', 'b.ts'])
})

it.skipIf(process.platform === 'win32')(
  'does not follow symlinks, including nested aliases',
  async () => {
    const dir = fixture()
    const link = join(dir, 'alias')
    symlinkSync(dir, link)
    writeFileSync(join(dir, 'document.txt'), 'hello')
    await expect(run([join(link, 'document.txt')])).rejects.toThrow('符号链接')
    expect((await run([dir])).stdout).toContain('跳过 1 项')
  },
)

it('fails closed for explicit private files, empty directories, and oversized files', async () => {
  const dir = fixture()
  const hidden = join(dir, '.env')
  writeFileSync(hidden, 'hidden')
  await expect(run([hidden])).rejects.toThrow('排除')
  await expect(run([dir])).rejects.toThrow('没有可统计')
  writeFileSync(join(dir, 'large.md'), Buffer.alloc(1024 * 1024 + 1))
  await expect(run([dir])).rejects.toThrow('1 MiB')
})

it('rejects invalid flags and non-text or oversized stdin', async () => {
  for (const args of [
    ['--encoding', 'unknown'],
    ['--budget=-1'],
    ['-b', '0.1'],
    ['-', '-'],
    ['--unsupported'],
  ]) {
    await expect(run(args, 'hello')).rejects.toThrow()
  }
  await expect(run(['-'], Buffer.from([0xff]))).rejects.toThrow('UTF-8')
  await expect(run(['-'], Buffer.alloc(1024 * 1024 + 1))).rejects.toThrow('1 MiB')
})

it('accepts an empty stdin and counts file + stdin independently in Chinese output', async () => {
  expect((await run(['-b', '0', '-'])).stdout).toContain('合计 0 tokens')
  const dir = fixture()
  const file = join(dir, 'unusual.extension')
  writeFileSync(file, 'a')
  const result = await run([file, '-', '-b', '1'], 'b')
  expect(result.status).toBe(2)
  expect(result.stdout).toContain('合计 2 tokens')
  expect(result.stdout).toContain('超出 1 tokens')
})

it('keeps UTF-8 characters across chunks and counts raw bytes including the BOM', async () => {
  const bytes = Buffer.from('\uFEFF你好')
  const input = Readable.from([bytes.subarray(0, 4), bytes.subarray(4)])
  const { stdout } = await runCommand(['--json'], input)
  expect(JSON.parse(stdout)).toMatchObject({ totalTokens: 2, totalBytes: 9, budget: null })
})

it('shows help interactively and requires a path for non-piped budget checks', async () => {
  const input = Readable.from([])
  expect((await runCommand([], input, true)).stdout).toContain('--budget')
  await expect(runCommand(['-b', '10'], input, true)).rejects.toThrow('路径')
})

it.each([
  [3, 1, 'hello world', 2, 0],
  [3, 2, 'hello world', 2, 2],
  [0, 0, '', 0, 0],
  [2, 2, 'hello', 1, 2],
  [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER - 1, 'hello', 1, 0],
] as const)(
  'checks the full input against budget %i minus reserve %i',
  async (budget, reserve, text, totalTokens, status) => {
    const result = await run(['--json', '-b', String(budget), '--reserve', String(reserve)], text)
    expect(result.status).toBe(status)
    expect(JSON.parse(result.stdout)).toMatchObject({
      budget,
      reserve,
      inputBudget: budget - reserve,
      totalTokens,
      overBudget: status === 2,
    })
  },
)

it('limits the displayed rows without changing totals, order, or budget status', async () => {
  const dir = fixture()
  writeFileSync(join(dir, 'short.md'), 'hello')
  writeFileSync(join(dir, 'long.md'), 'hello world')
  const result = await run([dir, '--budget', '3', '--reserve', '1', '--top', '1'])
  expect(result.status).toBe(2)
  expect(result.stdout).toContain('long.md')
  expect(result.stdout).not.toContain('short.md')
  expect(result.stdout).toContain('另有 1 项计入合计')
  expect(result.stdout).toContain('合计 3 tokens · 16 字节')
  expect(result.stdout).toContain('预算 3 tokens · 预留 1 tokens · 输入上限 2 tokens · 超出 1 tokens')
  const full = await run([dir, '--budget', '3'])
  expect(full.stdout).toContain('预算 3 tokens · 剩余 0 tokens')
  expect(await run([dir, '--budget', '3', '--top', '10'])).toEqual(full)
})

it('rejects invalid allocations, invalid listing limits, and truncated JSON requests', async () => {
  for (const args of [
    ['--reserve', '0'],
    ['--reserve', '3', '--budget', '2'],
    ['--budget', '2', '--reserve=-1'],
    ['--budget', '3', '--reserve', '0.2'],
    ['--budget', '9007199254740992'],
    ['--top', '0'],
    ['--top', '1e1'],
    ['--top', '9007199254740992'],
    ['--top', '1', '--json'],
  ]) {
    await expect(run(args, 'hello')).rejects.toThrow(/--(reserve|budget|top)/)
  }
})
