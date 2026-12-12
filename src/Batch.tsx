import { useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  FileText,
  FolderOpen,
  ListFilter,
  RotateCw,
  Settings2,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react'
import { analyze } from './engine/client'
import type { Encoding } from './engine/types'
import { csv, download, fileTypes, message, readText } from './lib/files'
import { dollar, limit, nf, usage } from './lib/data'
import { Heading, IconButton, type ViewProps } from './ui'
import './batch.css'

type Row = { file: File; id: number }
type Outcome = { count: number } | { error: string }
const maxFiles = 50
const collator = new Intl.Collator('zh-CN', { numeric: true })
const countOf = (result?: Outcome) => (result && 'count' in result ? result.count : -1)

// Files in different folders can have identical metadata. Only skip an import
// after checking the bytes too, and don't read large or inaccessible files here.
async function newFiles(existing: Row[], incoming: File[]) {
  const added: File[] = []
  const known = existing.map((row) => row.file)
  const buffers = new Map<File, Uint8Array>()
  async function bytes(file: File) {
    let data = buffers.get(file)
    if (!data) {
      data = new Uint8Array(await file.arrayBuffer())
      buffers.set(file, data)
    }
    return data
  }
  for (const file of incoming) {
    let duplicate = false
    for (const previous of known) {
      if (
        file.size > limit * 4 ||
        file.name !== previous.name ||
        file.size !== previous.size ||
        file.lastModified !== previous.lastModified
      )
        continue
      try {
        const a = await bytes(file),
          b = await bytes(previous)
        if (a.every((byte, i) => byte === b[i])) {
          duplicate = true
          break
        }
      } catch {
        // Keep unreadable files so the analysis can report their errors.
      }
    }
    if (!duplicate) {
      added.push(file)
      known.push(file)
    }
  }
  return added
}

function useBatch(rows: Row[], encoding: Encoding) {
  const [state, setState] = useState<{ encoding: Encoding; results: Map<number, Outcome> }>(() => ({
    encoding,
    results: new Map(),
  }))
  const [attempt, setAttempt] = useState(0)
  const memo = useRef(new WeakMap<File, Partial<Record<Encoding, Outcome>>>())
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const results = new Map<number, Outcome>()
    for (const { file, id } of rows) {
      const cached = memo.current.get(file)?.[encoding]
      if (cached) results.set(id, cached)
    }
    setState({ encoding, results: new Map(results) })
    async function run() {
      for (const { file, id } of rows) {
        if (results.has(id)) continue
        let result: Outcome
        try {
          const text = await readText(file)
          if (signal.aborted) return
          const { count } = await analyze(text, encoding, 0, signal)
          result = { count }
        } catch (error) {
          result = { error: message(error) }
        }
        if (signal.aborted) return
        memo.current.set(file, { ...memo.current.get(file), [encoding]: result })
        results.set(id, result)
        setState({ encoding, results: new Map(results) })
      }
    }
    void run()
    return () => controller.abort()
  }, [rows, encoding, attempt])
  const outcomes = rows.map((row) => ({
    ...row,
    result: state.encoding === encoding ? state.results.get(row.id) : undefined,
  }))
  function retry() {
    for (const { file, result } of outcomes) {
      const cached = memo.current.get(file)
      if (cached && result && 'error' in result) delete cached[encoding]
    }
    setAttempt((n) => n + 1)
  }
  return { outcomes, retry }
}

export default function Batch({ encoding, settings, notify, configure, ...props }: ViewProps) {
  const [rows, setRows] = useState<Row[]>([])
  const [excluded, setExcluded] = useState(new Set<number>())
  const [sort, setSort] = useState('default')
  const [dragging, setDragging] = useState(false)
  const [adding, setAdding] = useState(false)
  const next = useRef(0)
  const input = useRef<HTMLInputElement>(null)
  const { outcomes, retry } = useBatch(rows, encoding)
  const done = outcomes.filter((row) => row.result != null).length
  const failures = outcomes.filter((row) => row.result && 'error' in row.result).length
  if (sort === 'name') outcomes.sort((a, b) => collator.compare(a.file.name, b.file.name))
  if (sort === 'desc' || sort === 'asc')
    outcomes.sort((a, b) => {
      const x = countOf(a.result),
        y = countOf(b.result)
      if (x < 0 || y < 0) return Number(x < 0) - Number(y < 0)
      return sort === 'desc' ? y - x : x - y
    })
  const selected = outcomes.filter((row) => !excluded.has(row.id))
  const total = selected.reduce((sum, { result }) => sum + Math.max(0, countOf(result)), 0)
  const { inputBudget: budget, price } = settings
  const ready = selected.length > 0 && selected.every((row) => row.result != null) && !adding
  async function add(files: FileList) {
    if (!files.length || adding) return
    if (files.length > maxFiles) {
      notify('一次最多选择 ' + maxFiles + ' 个文件')
      return
    }
    setAdding(true)
    const incoming = Array.from(files)
    const fresh = await newFiles(rows, incoming)
    setAdding(false)
    if (fresh.length + rows.length > maxFiles) {
      notify('最多分析 ' + maxFiles + ' 个文件，请减少文件数')
      return
    }
    if (incoming.length > fresh.length)
      notify('已跳过 ' + (incoming.length - fresh.length) + ' 个重复文件')
    if (fresh.length) {
      const more = fresh.map((file) => ({ file, id: next.current++ }))
      setRows((prev) => [...prev, ...more])
    }
  }
  function exportData(type: 'csv' | 'json') {
    if (!ready) return
    const files = selected.map(({ file, result }) => ({ name: file.name, bytes: file.size, ...result }))
    const errors = files.filter((file) => 'error' in file).length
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
  function select(id: number, included: boolean) {
    setExcluded((prev) => {
      const ids = new Set(prev)
      if (included) ids.delete(id)
      else ids.add(id)
      return ids
    })
  }
  return (
    <>
      <Heading
        {...props}
        encoding={encoding}
        title="批量分析"
        disabled={!ready}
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
          if (e.target.files) void add(e.target.files)
          e.target.value = ''
        }}
      />
      <button
        disabled={adding}
        className={'card drop ' + (dragging ? 'drag ' : '') + (rows.length ? 'compact' : '')}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          void add(e.dataTransfer.files)
        }}
        onClick={() => input.current?.click()}
      >
        <span className="stat-icon violet">
          <UploadCloud />
        </span>
        <strong>{adding ? '正在检查文件…' : rows.length ? '继续添加文件' : '拖入文件或点击选择'}</strong>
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
            <button
              disabled={adding}
              className="link-btn"
              onClick={() => {
                setRows([])
                setExcluded(new Set())
                setSort('default')
              }}
            >
              <Trash2 size={15} />
              全部清空
            </button>
          </div>
          <div className="batch-summary" aria-live="polite">
            <div>
              <span>已选 Tokens</span>
              <strong>{nf(total)}</strong>
            </div>
            <div>
              <span>{settings.reserve ? '输入预算占用' : '上下文占用'}</span>
              <strong className={total > budget ? 'danger' : ''}>{usage(total, budget)}</strong>
            </div>
            <div>
              <span>预估输入费用</span>
              <strong>{dollar(total, price)}</strong>
            </div>
            <IconButton icon={Settings2} label="设置单价与预算" onClick={configure} />
          </div>
          {failures > 0 && (
            <div className="error-line batch-failures" role="status">
              <span>{failures} 个文件分析失败，未计入合计。</span>
              <button className="link-btn" onClick={retry}>
                <RotateCw size={14} />
                重试失败项
              </button>
            </div>
          )}
          <div className="batch-controls">
            <label className="batch-check">
              <input
                type="checkbox"
                aria-label="全选文件"
                checked={selected.length === rows.length}
                ref={(node) => {
                  if (node) node.indeterminate = selected.length > 0 && selected.length < rows.length
                }}
                onChange={(e) =>
                  setExcluded(e.target.checked ? new Set() : new Set(rows.map((r) => r.id)))
                }
              />
              全选
            </label>
            <span>
              已选 {selected.length} / {rows.length}
            </span>
            <small>仅导出已选文件</small>
            <label className="batch-sort">
              <ListFilter size={15} />
              <select aria-label="文件排序" value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="default">添加顺序</option>
                <option value="desc">Token 从多到少</option>
                <option value="asc">Token 从少到多</option>
                <option value="name">文件名 A–Z</option>
              </select>
              <ChevronDown size={14} />
            </label>
          </div>
          <div className="file-row labels">
            <span>文件名称</span>
            <span>字节数</span>
            <span>Tokens</span>
            <span>占比</span>
            <span />
          </div>
          {outcomes.map(({ id, file, result }) => {
            const checked = !excluded.has(id)
            return (
              <div key={id} className={'file-row' + (checked ? '' : ' excluded')}>
                <label className="batch-check">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => select(id, e.target.checked)}
                    aria-label={'选择 ' + file.name}
                  />
                  <FileText size={16} />
                  <span title={file.name}>{file.name}</span>
                </label>
                <span>{nf(file.size)}</span>
                {!result ? (
                  <span className="span-two">分析中…</span>
                ) : 'error' in result ? (
                  <span className="span-two danger">{result.error}</span>
                ) : (
                  <>
                    <b>{nf(result.count)}</b>
                    <span className="batch-share">
                      <span className="batch-track" aria-hidden="true">
                        <span
                          style={{ width: (checked && total ? (result.count / total) * 100 : 0) + '%' }}
                        />
                      </span>
                      {checked ? (total ? usage(result.count, total) : '0%') : '—'}
                    </span>
                  </>
                )}
                <IconButton
                  label={'移除 ' + file.name}
                  icon={X}
                  disabled={adding}
                  onClick={() => {
                    select(id, true)
                    setRows((old) => old.filter((row) => row.id !== id))
                  }}
                />
              </div>
            )
          })}
        </article>
      ) : null}
      <p className="note">
        各文件独立分词，合计不含文件间的分隔符。仅导出已选文件的名称、统计数据和错误信息，不含原文。
      </p>
    </>
  )
}
