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
