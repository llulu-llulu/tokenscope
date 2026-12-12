import { isUtf8 } from 'node:buffer'
import { constants, lstatSync, readdirSync, realpathSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { basename, join, relative, resolve, sep } from 'node:path'

const MiB = 1024 * 1024
const excludedNames = new Set([
  'node_modules',
  'dist',
  'standalone',
  'out',
  'build',
  'target',
  'vendor',
  'coverage',
  '__pycache__',
  'venv',
  'generated',
  'playwright-report',
  'test-results',
  'package-lock.json',
  'pnpm-lock.yaml',
  'npm-shrinkwrap.json',
])
const privateName =
  /(?:^|[._-])(?:env|secrets?|credentials?|service[-_]?accounts?|tokens?\.json|passwords?|api[-_]?keys?|private[-_]?key)(?:[._-]|$)/i
const excludedSuffix = /\.(?:key|p12|pfx|pem|jks|lock|map|tsbuildinfo|min\.\w+|generated\.\w+)$/i

function ignored(name: string) {
  return (
    name.startsWith('.') ||
    excludedNames.has(name.toLowerCase()) ||
    privateName.test(name) ||
    excludedSuffix.test(name) ||
    /^id_(?:rsa|ed25519|ecdsa|dsa)/i.test(name)
  )
}

const textFile =
  /^(?:Dockerfile|Makefile|README|LICENSE)$|\.(?:txt|mdx?|rst|prompt|jsonl?|ya?ml|toml|csv|tsv|xml|html?|css|scss|sql|sh|py|go|rs|java|kt|swift|rb|php|[cm]?[jt]sx?|vue|svelte|c|cpp|cc|h|hpp|cs)$/i

type Source = { path: string; explicit: boolean }

function collect(paths: string[]) {
  const files = new Map<string, Source>()
  const directories = new Set<string>()
  let visited = 0
  let skipped = 0

  function visit(path: string, explicit: boolean) {
    if (++visited > 20_000) throw new Error('扫描超过 20,000 项，请缩小目录范围')
    const name = basename(path)
    if (explicit) {
      const parts = relative(process.cwd(), path).split(sep)
      if (parts.some((part) => part !== '..' && ignored(part)) || realpathSync.native(path) !== path)
        throw new Error(`路径已排除或包含符号链接：${path}`)
    }
    if (ignored(name)) {
      if (explicit) throw new Error(`路径已排除：${path}`)
      skipped++
      return
    }
    const stat = lstatSync(path)
    if (stat.isDirectory()) {
      if (directories.has(path)) return
      directories.add(path)
      for (const entry of readdirSync(path)) visit(join(path, entry), false)
    } else if (stat.isFile() && (explicit || textFile.test(name))) {
      if (stat.size > MiB) throw new Error(`单个文件超过 1 MiB：${path}`)
      if (explicit || !files.has(path)) files.set(path, { path, explicit })
    } else if (explicit) {
      throw new Error(`不是普通文件或目录：${path}`)
    } else {
      skipped++
    }
  }

  for (const path of paths) {
    if (path === '-') {
      if (files.has('-')) throw new Error('标准输入只能读取一次')
      files.set('-', { path, explicit: true })
    } else visit(resolve(path), true)
  }
  if (files.size > 2000) throw new Error('候选文件超过 2,000 个，请分批分析')
  return { files, skipped }
}

async function readBytes(path: string, stdin: AsyncIterable<Buffer>) {
  const handle = path === '-' ? null : await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  const chunks: Buffer[] = []
  let bytes = 0
  try {
    for await (const chunk of handle?.createReadStream({ autoClose: false }) ?? stdin) {
      bytes += chunk.length
      if (bytes > MiB) throw new Error(`单个输入超过 1 MiB：${path}`)
      chunks.push(chunk)
    }
    return Buffer.concat(chunks)
  } finally {
    await handle?.close()
  }
}

export async function scan(
  paths: string[],
  stdin: AsyncIterable<Buffer>,
  count: (text: string) => Promise<number>,
) {
  const sources = collect(paths)
  const files = []
  let scanned = 0
  for (const { path, explicit } of sources.files.values()) {
    const data = await readBytes(path, stdin)
    scanned += data.length
    if (scanned > 32 * MiB) throw new Error('候选文件合计超过 32 MiB，请分批分析')
    const text = data.toString('utf8')
    // Permit common text whitespace, but reject NUL, escape and other control characters.
    if (!isUtf8(data) || /(?![\t\n\r\f])\p{Cc}/u.test(text)) {
      if (explicit) throw new Error(`需要 UTF-8 纯文本：${path}`)
      sources.skipped++
      continue
    }
    files.push({
      path: path === '-' ? '<stdin>' : relative(process.cwd(), path),
      tokens: await count(text),
      bytes: data.length,
    })
  }
  if (!files.length) throw new Error('没有可统计的文本文件，请检查路径和文件类型')
  files.sort((a, b) => b.tokens - a.tokens || a.path.localeCompare(b.path, 'en'))
  return { files, skipped: sources.skipped }
}
