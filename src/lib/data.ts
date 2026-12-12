import type { Encoding } from '../engine/types'

export const encodings = [
  'o200k_base',
  'cl100k_base',
  'p50k_base',
] as const satisfies readonly Encoding[]
export const vocabHint: Record<Encoding, string> = {
  o200k_base: 'GPT-4o · GPT-4.1',
  cl100k_base: 'GPT-4 · GPT-3.5 Turbo',
  p50k_base: 'Codex · text-davinci-003',
}
export const examples = {
  中英混合: `Hello, TokenScope! 👋

每一个 Token，都是模型理解世界的一小步。
Language models read text one token at a time.

试试这行代码，看看数字是如何被切分的：
const speedOfLight = 299_792_458; // m/s`,
  中文诗词: `春江花月夜 · 张若虚（节选）

春江潮水连海平，海上明月共潮生。
滟滟随波千万里，何处春江无月明！
江流宛转绕芳甸，月照花林皆似霰。
空里流霜不觉飞，汀上白沙看不见。`,
  英文段落: `A good map has room for surprises.

Trace a blue line across the page and you'll find a river. Follow the river and you'll find a town. Somewhere in that town, a baker is buying an atlas and dreaming of the sea.`,
  TypeScript: `type Reading = { timestamp: number; value: number }

function average(data: Reading[]) {
  if (!data.length) return null
  return data.reduce((sum, d) => sum + d.value, 0) / data.length
}

console.log(average([{ timestamp: Date.now(), value: 42 }]))`,
  '多语言与 emoji': `你好，世界！🌏
Hello, world! 👋🏽
こんにちは、世界！🗻
안녕하세요, 세계! 🌙
مرحبا بالعالم 🌍
Bonjour le monde ! 🥐

👩🏽‍💻  🧑‍🚀  ☕️  🏳️‍🌈  🌊`,
}
export const beforeDemo = `请你担任一位有丰富经验的技术编辑，认真阅读提供的文章，帮我完成以下任务。

1. 请用中文提炼文章的三个核心观点。
2. 针对每一个观点，请分别给出一个具体的例子。
3. 最后，请使用 Markdown 表格的形式来呈现结果。

请注意，不要添加原文中没有的信息。`
export const afterDemo = `你是技术编辑。用中文提炼文章的三个核心观点，各附一个原文例子。用 Markdown 表格呈现，不添加原文以外的信息。`
export const limit = 100_000
export const previewLimit = 2_000
export const nf = (n: number) => n.toLocaleString('en-US')
export const readHex = (bytes: number[]) =>
  bytes.map((x) => x.toString(16).padStart(2, '0').toUpperCase()).join(' ')
export const chars = (text: string) => Array.from(text).length
export const byteLength = (text: string) => new TextEncoder().encode(text).length

export function usage(count: number, budget: number) {
  if (budget === 0) return count === 0 ? '0%' : '已超限'
  const percent = (count / budget) * 100
  if (percent > 0 && percent < 0.01) return '<0.01%'
  if (percent < 100 && percent > 99.99) return '<100%'
  if (percent > 100 && percent < 100.01) return '>100%'
  return nf(Number(percent.toFixed(2))) + '%'
}

export function dollar(count: number, price: number) {
  const amount = (count / 1e6) * price
  if (amount > 0 && amount < 0.000001) return '<$0.000001'
  return '$' + amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 })
}

export function distribution(values: { bytes: number[] }[], bins = 8) {
  const counts: number[] = Array(bins).fill(0)
  for (const item of values) counts[Math.min(item.bytes.length, bins) - 1]++
  return counts
}
