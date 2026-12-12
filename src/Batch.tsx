import { useEffect, useRef, useState } from 'react'
import { FileText, FolderOpen, Settings2, Trash2, UploadCloud, X } from 'lucide-react'
import { analyze } from './engine/client'
import type { Encoding } from './engine/types'
import { csv, download, fileTypes, message, readText } from './lib/files'
import { dollar, nf, usage } from './lib/data'
import { Heading, IconButton, type ViewProps } from './ui'

type Row = { file: File; id: number }
type Outcome = { count: number } | { error: string }
const maxFiles = 50

function useBatch(rows: Row[], encoding: Encoding) {
  const [state, setState] = useState<{ encoding: Encoding; results: Map<number, Outcome> }>(() => ({
    encoding,
    results: new Map(),
  }))
  const memo = useRef(new WeakMap<File, Partial<Record<Encoding, Outcome>>>())
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const results = new Map<number, Outcome>()
    if (rows.length === 0) setState({ encoding, results })
    async function run() {
      for (const { file, id } of rows) {
        const byEncoding = memo.current.get(file) ?? {}
        let result = byEncoding[encoding]
        if (!result) {
          try {
            const text = await readText(file)
            if (signal.aborted) return
            const { count } = await analyze(text, encoding, 0, signal)
            result = { count }
          } catch (error) {
            if (signal.aborted) return
            result = { error: message(error) }
          }
          if (signal.aborted) return
          byEncoding[encoding] = result
          memo.current.set(file, byEncoding)
        }
        results.set(id, result)
        setState({ encoding, results: new Map(results) })
      }
    }
    void run()
    return () => controller.abort()
  }, [rows, encoding])
  return rows.map((row) => ({
    ...row,
    result: state.encoding === encoding ? state.results.get(row.id) : undefined,
  }))
}

export default function Batch({ encoding, settings, notify, configure, ...props }: ViewProps) {
  const [rows, setRows] = useState<Row[]>([])
  const [dragging, setDragging] = useState(false)
  const next = useRef(0)
  const input = useRef<HTMLInputElement>(null)
  const outcomes = useBatch(rows, encoding)
  const done = outcomes.filter((row) => row.result != null).length
  const errors = outcomes.filter((row) => row.result && 'error' in row.result).length
  const total = outcomes.reduce(
    (acc, { result }) => acc + (result && 'count' in result ? result.count : 0),
    0,
  )
  const { budget, price } = settings
  function add(files: FileList) {
    if (!files.length) return
    if (files.length + rows.length > maxFiles) {
      notify('一次最多分析 ' + maxFiles + ' 个文件，请减少文件数')
      return
    }
    const more = Array.from(files, (file) => ({ file, id: next.current++ }))
    setRows((prev) => [...prev, ...more])
  }
  function exportData(type: 'csv' | 'json') {
    const files = outcomes.map(({ file, result }) => ({ name: file.name, bytes: file.size, ...result }))
    download(
      'batch',
      type,
      type === 'json'
        ? { encoding, settings, total, errors, files }
        : csv([
            ['name', 'encoding', 'bytes', 'tokens', 'error'],
            ...files.map((file) => [
              file.name,
              encoding,
              file.bytes,
              'count' in file ? file.count : '',
              'error' in file ? file.error : '',
            ]),
          ]),
    )
  }
  return (
    <>
      <Heading
        {...props}
        encoding={encoding}
        title="批量分析"
        disabled={!rows.length || done < rows.length}
        exportData={exportData}
      />
      <input
        hidden
        ref={input}
        multiple
        type="file"
        aria-label="导入多个文件"
        accept={fileTypes}
        onChange={(e) => {
          if (e.target.files) add(e.target.files)
          e.target.value = ''
        }}
      />
      <button
        className={'card drop ' + (dragging ? 'drag ' : '') + (rows.length ? 'compact' : '')}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          add(e.dataTransfer.files)
        }}
        onClick={() => input.current?.click()}
      >
        <span className="stat-icon violet">
          <UploadCloud />
        </span>
        <strong>{rows.length ? '继续添加文件' : '拖入文件或点击选择'}</strong>
        <span>
          支持 UTF-8 文本、Markdown、代码和 JSON 等，最多 50 个文件，每个上限 10 万个 UTF-16 单元。
        </span>
        {!rows.length && (
          <span className="btn primary">
            <FolderOpen size={16} />
            选择本地文件
          </span>
        )}
      </button>
      {rows.length ? (
        <article className="card report">
          <div className="panel-head">
            <h2>
              分析结果
              <span className="tag">
                {done} / {rows.length} 文件
              </span>
            </h2>
            <button className="link-btn" onClick={() => setRows([])}>
              <Trash2 size={15} />
              全部清空
            </button>
          </div>
          <div className="batch-summary">
            <div>
              <span>合计 Tokens</span>
              <strong>{nf(total)}</strong>
            </div>
            <div>
              <span>上下文占用</span>
              <strong className={total > budget ? 'danger' : ''}>{usage(total, budget)}</strong>
            </div>
            <div>
              <span>预估输入费用</span>
              <strong>{dollar(total, price)}</strong>
            </div>
            <IconButton icon={Settings2} label="设置单价与预算" onClick={configure} />
          </div>
          {errors > 0 && <p className="error-line">{errors} 个文件分析失败，未计入合计。</p>}
          <div className="file-row labels">
            <span>文件名称</span>
            <span>字节数</span>
            <span>Tokens</span>
            <span>占比</span>
            <span />
          </div>
          {outcomes.map(({ id, file, result }) => (
            <div key={id} className="file-row">
              <div>
                <FileText size={16} />
                <span title={file.name}>{file.name}</span>
              </div>
              <span>{nf(file.size)}</span>
              {!result ? (
                <span className="span-two">分析中…</span>
              ) : 'error' in result ? (
                <span className="span-two danger">{result.error}</span>
              ) : (
                <>
                  <b>{nf(result.count)}</b>
                  <span>{total ? usage(result.count, total) : '0%'}</span>
                </>
              )}
              <IconButton
                label={'移除 ' + file.name}
                icon={X}
                onClick={() => setRows((old) => old.filter((row) => row.id !== id))}
              />
            </div>
          ))}
        </article>
      ) : null}
      <p className="note">
        每个文件独立分词后相加，不计入文件之间的分隔符。导出的报告包含文件名和统计数据，文件内容只在本机处理。
      </p>
    </>
  )
}
