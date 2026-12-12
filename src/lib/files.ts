import { limit, nf } from './data'

export const message = (error: unknown) => (error instanceof Error ? error.message : '处理失败，请重试')
export const fileTypes =
  '.txt,.md,.mdx,.csv,.tsv,.json,.jsonl,.html,.css,.js,.jsx,.ts,.tsx,.vue,.go,.rs,.java,.py,.rb,.cpp,.h,.sql,.xml,.yaml,.yml,.toml,.log'
export async function readText(file: File) {
  if (file.size > limit * 4) throw new Error('文件过大，最多支持 ' + nf(limit) + ' 个 UTF-16 单元')
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer())
    if (/(?![\t\n\r\f])\p{Cc}/u.test(text)) throw new Error()
  } catch {
    throw new Error('请使用 UTF-8 纯文本文件')
  }
  if (text.length > limit) throw new Error('文本超过 ' + nf(limit) + ' 个 UTF-16 单元')
  return text
}

export function csv(rows: (number | string)[][]) {
  // Prevent formula execution when a spreadsheet opens text cells.
  return (
    '\uFEFF' +
    rows
      .map((row) =>
        row
          .map((cell) => {
            if (typeof cell === 'number') return String(cell)
            const safe = /^[\s\uFEFF]*[=@+\-]/u.test(cell) || /^[\t\r\n]/.test(cell) ? "'" + cell : cell
            return '"' + safe.replaceAll('"', '""') + '"'
          })
          .join(','),
      )
      .join('\r\n')
  )
}
export function download(name: string, type: 'json' | 'csv', data: unknown) {
  const blob = new Blob([type === 'json' ? JSON.stringify(data, null, 2) : String(data)], {
    type: type === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'tokenscope-' + name + '.' + type
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
