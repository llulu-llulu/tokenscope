import { parseArgs } from 'node:util'
import { analyzeDirect } from '../src/engine/direct'
import { scan } from './inputs'

const help = `TokenScope · 本地 Token 统计

用法  npm run -s tokens -- [选项] [文件、目录或 - ...]

  -e, --encoding 名称   o200k_base（默认）、cl100k_base 或 p50k_base
  -b, --budget 数量     设置总预算，输入超限时以状态码 2 退出
      --reserve 数量    从总预算中预留输出或其他开销，需配合 --budget
      --top 数量        只列出用量最高的前几项，合计仍统计全部输入，不能与 --json 同用
  -j, --json            输出 JSON，方便在 CI 中处理
  -h, --help            查看帮助

省略路径时读取管道输入。每个文件单独计数，单个输入最多 1 MiB。
示例  npm run -s tokens -- --budget 8192 --reserve 2048 --top 3 src/engine`

function parse(args: string[]) {
  try {
    return parseArgs({
      args,
      allowPositionals: true,
      options: {
        encoding: { type: 'string', short: 'e', default: 'o200k_base' },
        budget: { type: 'string', short: 'b' },
        reserve: { type: 'string' },
        top: { type: 'string' },
        json: { type: 'boolean', short: 'j' },
        help: { type: 'boolean', short: 'h' },
      },
    })
  } catch {
    throw new Error('选项无效或缺少参数，请使用 --help 查看用法')
  }
}

function integerOption(name: string, value: string | undefined) {
  if (value === undefined) return null
  const number = Number(value)
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number))
    throw new Error(`--${name} 需要非负的安全整数`)
  return number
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
  const budget = integerOption('budget', values.budget)
  const reserve = integerOption('reserve', values.reserve)
  const top = integerOption('top', values.top)
  if (reserve !== null) {
    if (budget === null) throw new Error('--reserve 需要同时设置 --budget')
    if (reserve > budget) throw new Error('--reserve 不能超过 --budget')
  }
  if (top === 0) throw new Error('--top 必须大于 0')
  if (top !== null && values.json) throw new Error('--top 不能与 --json 同时使用')
  const inputBudget = budget === null ? null : budget - (reserve ?? 0)
  if (!positionals.length && interactive) throw new Error('请指定输入路径或用 - 读取标准输入')

  const { files, skipped } = await scan(
    positionals.length ? positionals : ['-'],
    stdin,
    async (text) => (await analyzeDirect(text, encoding, 0)).count,
  )
  const totalTokens = files.reduce((sum, file) => sum + file.tokens, 0)
  const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0)
  const overBudget = inputBudget !== null && totalTokens > inputBudget
  const status = overBudget ? 2 : 0
  if (values.json) {
    const stdout = JSON.stringify({
      encoding,
      files,
      skipped,
      totalTokens,
      totalBytes,
      budget,
      ...(reserve === null ? {} : { reserve, inputBudget }),
      overBudget,
    })
    return { status, stdout }
  }
  const visible = top === null ? files : files.slice(0, top)
  const lines = [
    `TokenScope · ${encoding} · ${files.length} 个输入 · 跳过 ${skipped} 项`,
    ...visible.map((file) => `${String(file.tokens).padStart(9)} tokens   ${printable(file.path)}`),
    ...(visible.length < files.length ? [`另有 ${files.length - visible.length} 项计入合计`] : []),
    `合计 ${totalTokens} tokens · ${totalBytes} 字节`,
  ]
  if (inputBudget !== null) {
    const allocation =
      reserve === null
        ? `预算 ${budget} tokens`
        : `预算 ${budget} tokens · 预留 ${reserve} tokens · 输入上限 ${inputBudget} tokens`
    lines.push(
      `${allocation} · ${overBudget ? '超出' : '剩余'} ${Math.abs(inputBudget - totalTokens)} tokens`,
    )
  }
  return { status, stdout: lines.join('\n') }
}
