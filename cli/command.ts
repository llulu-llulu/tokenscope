import { parseArgs } from 'node:util'
import { analyzeDirect } from '../src/engine/direct'
import { scan } from './inputs'

const help = `TokenScope · 本地 Token 统计

用法  npm run -s tokens -- [选项] [文件、目录或 - ...]

  -e, --encoding 名称   o200k_base（默认）、cl100k_base 或 p50k_base
  -b, --budget 数量     总 Token 数超过上限时以状态码 2 退出
  -j, --json            输出 JSON，方便在 CI 中处理
  -h, --help            查看帮助

省略路径时读取管道输入。每个文件单独计数，单个输入最多 1 MiB。
示例  npm run -s tokens -- --budget 8192 src/engine`

function parse(args: string[]) {
  try {
    return parseArgs({
      args,
      allowPositionals: true,
      options: {
        encoding: { type: 'string', short: 'e', default: 'o200k_base' },
        budget: { type: 'string', short: 'b' },
        json: { type: 'boolean', short: 'j' },
        help: { type: 'boolean', short: 'h' },
      },
    })
  } catch {
    throw new Error('选项无效或缺少参数，请使用 --help 查看用法')
  }
}

// Do not let untrusted file names inject line breaks or terminal commands.
export function printable(name: string) {
  return name.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '�')
}

export async function runCommand(args: string[], stdin: AsyncIterable<Buffer>, interactive = false) {
  const { values, positionals } = parse(args)
  if (values.help || (args.length === 0 && interactive)) {
    return { status: 0, stdout: help }
  }
  const { encoding } = values
  if (encoding !== 'o200k_base' && encoding !== 'cl100k_base' && encoding !== 'p50k_base')
    throw new Error('编码应为 o200k_base、cl100k_base 或 p50k_base')
  let budget = null
  if (values.budget !== undefined) {
    budget = Number(values.budget)
    if (!/^\d+$/.test(values.budget) || !Number.isSafeInteger(budget))
      throw new Error('--budget 需要非负的安全整数')
  }
  if (!positionals.length && interactive) throw new Error('请指定输入路径或用 - 读取标准输入')

  const { files, skipped } = await scan(
    positionals.length ? positionals : ['-'],
    stdin,
    async (text) => (await analyzeDirect(text, encoding, 0)).count,
  )
  const totalTokens = files.reduce((sum, file) => sum + file.tokens, 0)
  const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0)
  const overBudget = budget !== null && totalTokens > budget
  const status = overBudget ? 2 : 0
  if (values.json) {
    const stdout = JSON.stringify({
      encoding,
      files,
      skipped,
      totalTokens,
      totalBytes,
      budget,
      overBudget,
    })
    return { status, stdout }
  }
  const lines = [
    `TokenScope · ${encoding} · ${files.length} 个输入 · 跳过 ${skipped} 项`,
    ...files.map((file) => `${String(file.tokens).padStart(9)} tokens   ${printable(file.path)}`),
    `合计 ${totalTokens} tokens · ${totalBytes} 字节`,
  ]
  if (budget !== null)
    lines.push(
      `预算 ${budget} tokens · ${overBudget ? '超出' : '剩余'} ${Math.abs(budget - totalTokens)} tokens`,
    )
  return { status, stdout: lines.join('\n') }
}
