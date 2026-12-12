import { Fragment, memo, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import {
  ArrowDownToLine,
  CaseSensitive,
  ChartBar,
  ChartColumn,
  ClipboardPaste,
  Coins,
  FileText,
  Gauge,
  Hash,
  Layers,
  MousePointer2,
  PanelTop,
  Pin,
  Settings2,
  Trash2,
  Upload,
  Undo2,
  X,
} from 'lucide-react'
import { analyze } from './engine/client'
import type { Analysis, Encoding, Token } from './engine/types'
import { useAnalysis } from './useAnalysis'
import {
  byteLength,
  chars,
  distribution,
  dollar,
  encodings,
  examples,
  limit,
  nf,
  previewLimit,
  readHex,
  usage,
  vocabHint,
} from './lib/data'
import { csv, download, fileTypes, message, readText } from './lib/files'
import { CopyButton, Heading, IconButton, Menu, type Notify, type ViewProps } from './ui'

type Props = ViewProps & { text: string; setText: (value: string) => void }
type Mode = '分词' | 'ID' | '字节'
const modes: Mode[] = ['分词', 'ID', '字节']

function Stats({
  text,
  count,
  settings,
  configure,
}: Pick<Props, 'text' | 'settings' | 'configure'> & { count?: number }) {
  const length = useMemo(() => chars(text), [text])
  const { budget, price } = settings
  return (
    <div className="stats card">
      <div>
        <span className="stat-icon violet">
          <Layers />
        </span>
        <div>
          <div className="sub">Token 数</div>
          <strong className="accent" data-testid="total">
            {count == null ? '—' : nf(count)}
          </strong>
        </div>
      </div>
      <div>
        <span className="stat-icon blue">
          <CaseSensitive />
        </span>
        <div>
          <div className="sub">字符数</div>
          <strong>{nf(length)}</strong>
        </div>
      </div>
      <div>
        <span className="stat-icon green">
          <Coins />
        </span>
        <div>
          <div className="sub" title={'按每百万输入 Token $' + price + ' 的自定义单价估算'}>
            预估输入费用 <IconButton label="设置输入单价" icon={Settings2} onClick={configure} />
          </div>
          <strong className="money">{count == null ? '—' : dollar(count, price)}</strong>
        </div>
      </div>
      <div>
        <span className="stat-icon amber">
          <Gauge />
        </span>
        <div>
          <div className="sub" title={'按 ' + nf(budget) + ' Tokens 的自定义预算计算'}>
            上下文占用 <IconButton label="设置上下文预算" icon={Settings2} onClick={configure} />
          </div>
          <strong className={(count ?? 0) > budget ? 'danger' : ''}>
            {count == null ? '—' : usage(count, budget)}
          </strong>{' '}
          <small title={'预算 ' + nf(budget) + ' Tokens'}>/ {nf(budget)}</small>
        </div>
      </div>
    </div>
  )
}

function Editor({
  text,
  setText,
  notify,
  encoding,
}: Pick<Props, 'text' | 'setText' | 'notify' | 'encoding'>) {
  const [previous, setPrevious] = useState<string>()
  const [selection, setSelection] = useState('')
  const { data: selected } = useAnalysis(selection, encoding)
  const area = useRef<HTMLTextAreaElement>(null)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const field = area.current!
    const update = () => setSelection(field.value.slice(field.selectionStart, field.selectionEnd))
    field.addEventListener('select', update)
    field.addEventListener('selectionchange', update)
    return () => {
      field.removeEventListener('select', update)
      field.removeEventListener('selectionchange', update)
    }
  }, [])
  const [drag, setDrag] = useState(false)
  const rows = useMemo(() => text.split(/\r\n?|\n/).length, [text])
  function replace(source: string) {
    if (source.length > limit) {
      notify('文本过长，最多支持 ' + nf(limit) + ' 个 UTF-16 单元')
      return
    }
    setSelection('')
    if (source !== text) setPrevious(text)
    setText(source)
    area.current?.focus()
    if (area.current) area.current.scrollTop = 0
  }
  async function load(files: FileList) {
    if (files.length !== 1) {
      notify('请选择单个文本文件，多文件请使用批量分析')
      return
    }
    try {
      replace(await readText(files[0]))
    } catch (error) {
      notify(message(error))
    }
  }
  return (
    <article
      className={'card editor ' + (drag ? 'drag' : '')}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setDrag(false)
        void load(e.dataTransfer.files)
      }}
    >
      <div className="panel-head">
        <h2>
          <FileText />
          输入文本
        </h2>
        <div className="tools">
          <Menu
            className="sample"
            title="示例文本"
            items={Object.entries(examples).map(([label, value]) => ({
              label,
              onClick: () => replace(value),
              active: text === value,
            }))}
          />
          <span className="divider" />
          <IconButton
            label="粘贴并替换文本"
            icon={ClipboardPaste}
            onClick={async () => {
              try {
                replace(await navigator.clipboard.readText())
              } catch {
                notify('请在输入框中使用 Ctrl / ⌘ + V 粘贴')
              }
            }}
          />
          <CopyButton content={text} label="复制原文" notify={notify} />
          <IconButton label="清空文本" icon={Trash2} disabled={!text} onClick={() => replace('')} />
        </div>
      </div>
      <textarea
        ref={area}
        aria-label="输入文本"
        spellCheck={false}
        autoCapitalize="off"
        value={text}
        placeholder="在这里输入、粘贴文本，或拖入 UTF-8 文件…"
        onChange={(e) => {
          if (e.target.value.length > limit) {
            notify('已超出 ' + nf(limit) + ' 个 UTF-16 单元的限制')
            return
          }
          setSelection('')
          setPrevious(undefined)
          setText(e.target.value)
        }}
      />
      <div className="panel-foot">
        <input
          type="file"
          hidden
          ref={input}
          aria-label="导入单个文件"
          accept={fileTypes}
          onChange={(e) => {
            if (e.target.files?.length) void load(e.target.files)
            e.target.value = ''
          }}
        />
        <button className="link-btn" onClick={() => input.current?.click()}>
          <Upload size={15} />
          导入文件
        </button>
        {previous !== undefined && (
          <button
            className="link-btn accent"
            onClick={() => {
              setText(previous)
              setPrevious(undefined)
              setSelection('')
              area.current?.focus()
            }}
          >
            <Undo2 size={14} />
            撤销
          </button>
        )}
        <div className="meta">
          {selection ? (
            <span className="accent" title="选区单独编码，边界可能与全文不同">
              选区 {nf(chars(selection))} 字符 · {selected ? nf(selected.count) : '…'} Tokens
            </span>
          ) : (
            <>
              {nf(rows)} 行<span>·</span>
              {nf(byteLength(text))} 字节<span>·</span>UTF-8
            </>
          )}
        </div>
      </div>
    </article>
  )
}

function showToken(t: Token, mode: Mode) {
  if (mode === 'ID') return String(t.id)
  if (mode === '字节') return readHex(t.bytes)
  if (!t.text) return '◌'
  if (/^ +$/.test(t.text)) return '·'.repeat(t.text.length)
  return t.text.replaceAll('\t', '⇥').replaceAll('\r', '␍').replaceAll('\n', '↵')
}

function TokenList({ data, mode }: { data: Analysis; mode: Mode }) {
  const { tokens } = data
  const [pinned, pin] = useState<number>()
  const [hover, point] = useState<number>()
  const index = pinned ?? hover
  const current = index == null ? undefined : tokens[index]
  return (
    <>
      <TokenButtons data={data} mode={mode} pinned={pinned} pin={pin} point={point} />
      <div className="panel-foot detail">
        {current ? (
          <>
            <span className="identifier" title={'UTF-16 [' + current.start + ', ' + current.end + ')'}>
              {pinned != null ? <Pin size={14} /> : <Hash size={14} />}
              {(index ?? 0) + 1}
            </span>
            <span>
              ID <b>{current.id}</b>
            </span>
            <code title={readHex(current.bytes)}>{readHex(current.bytes)}</code>
            <span>{current.bytes.length} B</span>
            {pinned != null && (
              <IconButton
                label="解除固定"
                icon={X}
                onClick={() => {
                  point(undefined)
                  pin(undefined)
                }}
              />
            )}
          </>
        ) : (
          <>
            <MousePointer2 size={14} />
            悬停查看详情，点击固定 Token
          </>
        )}
      </div>
    </>
  )
}

// Updating the hover details must not rebuild thousands of token buttons.
const TokenButtons = memo(function TokenButtons({
  data,
  mode,
  pinned,
  pin,
  point,
}: {
  data: Analysis
  mode: Mode
  pinned?: number
  pin: (i?: number) => void
  point: (i?: number) => void
}) {
  const { tokens, truncated } = data
  const [focusIndex, setFocusIndex] = useState(0)
  function onKey(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    if (e.key === 'Escape') pin(undefined)
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      const next = i + (e.key === 'ArrowRight' ? 1 : -1)
      if (next < 0 || next >= tokens.length) return
      if (pinned != null) pin(next)
      e.currentTarget.parentElement
        ?.querySelector<HTMLButtonElement>('[data-index="' + next + '"]')
        ?.focus()
    }
  }
  return (
    <>
      <div
        className={'token-pane ' + (mode === '分词' ? 'words' : 'codes')}
        data-testid="tokens"
        onMouseLeave={() => point(undefined)}
      >
        {tokens.map((token, i) => {
          const label = showToken(token, mode)
          const breaks = mode === '分词' ? Math.min(2, token.text.split('\n').length - 1) : 0
          return (
            <Fragment key={i}>
              <button
                type="button"
                className={'tok c' + (i % 6)}
                aria-label={'第 ' + (i + 1) + ' 个 Token，ID ' + token.id + '，' + label}
                aria-pressed={pinned === i}
                data-index={i}
                tabIndex={i === (pinned ?? focusIndex) ? 0 : -1}
                onMouseEnter={() => point(i)}
                onFocus={() => {
                  setFocusIndex(i)
                  point(i)
                }}
                onBlur={() => point(undefined)}
                onKeyDown={(e) => onKey(e, i)}
                onClick={() => pin(i === pinned ? undefined : i)}
              >
                {label}
              </button>
              {breaks >= 1 && <br />}
              {breaks === 2 && <span className="line-break" />}
            </Fragment>
          )
        })}
        {truncated && <div className="note">预览前 {nf(tokens.length)} 个 Token，导出可查看全部。</div>}
      </div>
    </>
  )
})

function Viewer({
  data,
  notify,
  error,
  retry,
}: {
  data?: Analysis
  notify: Notify
  error?: string
  retry: () => void
}) {
  const [mode, setMode] = useState<Mode>('分词')
  const copy =
    data?.tokens
      .map((t) => (mode === '分词' ? t.text : showToken(t, mode)))
      .join(mode === '分词' ? '' : ' ') ?? ''
  return (
    <article className="card viewer">
      <div className="panel-head">
        <h2>
          <PanelTop />
          Token 可视化
        </h2>
        <div className="tools">
          <div className="segments">
            {modes.map((name) => (
              <button key={name} onClick={() => setMode(name)} aria-pressed={mode === name}>
                {name}
              </button>
            ))}
          </div>
          <CopyButton label={'复制' + mode + '预览'} content={copy} notify={notify} />
        </div>
      </div>
      {data?.tokens.length ? (
        <TokenList key={mode} data={data} mode={mode} />
      ) : (
        <div className="placeholder" role="status">
          {error ? (
            <>
              {error}
              <button className="btn" onClick={retry}>
                重试
              </button>
            </>
          ) : data ? (
            '输入文本后，分词结果会出现在这里。'
          ) : (
            '正在分析…'
          )}
        </div>
      )}
    </article>
  )
}

function Charts({
  counts,
  data,
  encoding,
  setEncoding,
  retry,
}: {
  counts: (number | undefined)[]
  data?: Analysis
  encoding: Encoding
  setEncoding: Props['setEncoding']
  retry: () => void
}) {
  const max = Math.max(1, ...counts.map((n) => n ?? 0))
  const freq = distribution(data?.tokens ?? [])
  const peak = Math.max(...freq, 1)
  const [under, setUnder] = useState<number>()
  return (
    <div className="pair charts">
      <article className="card">
        <div className="chart-head">
          <h2>
            <ChartBar />
            编码对比
          </h2>
          <span>Token 数</span>
        </div>
        <div className="bars">
          {encodings.map((e, i) => (
            <button
              key={e}
              className={'bar bar-' + i}
              aria-pressed={e === encoding}
              title={'切换至 ' + e + ' · ' + vocabHint[e]}
              onClick={() => {
                if (counts[i] == null) retry()
                setEncoding(e)
              }}
            >
              <span>{e}</span>
              <div className="track">
                <div style={{ width: ((counts[i] ?? 0) / max) * 100 + '%' }} />
              </div>
              <b>{counts[i] == null ? '—' : nf(counts[i])}</b>
            </button>
          ))}
        </div>
      </article>
      <article className="card">
        <div className="chart-head">
          <h2>
            <ChartColumn />
            Token 长度分布
          </h2>
          <span>
            {data?.truncated ? '前 ' + nf(data.tokens.length) + ' 个 · ' : ''}
            {under == null ? '按 UTF-8 字节数' : freq[under] + ' 个 Token'}
          </span>
        </div>
        <div
          className="histogram"
          role="img"
          aria-label={'按字节数统计 Token，1 至 7 以及 8 字节以上的数量依次为 ' + freq.join('、')}
        >
          {freq.map((n, i) => (
            <div
              className="bin"
              key={i}
              onMouseEnter={() => setUnder(i)}
              onMouseLeave={() => setUnder(undefined)}
            >
              <div>
                <span style={{ height: (n / peak) * 100 + '%' }}>{n !== 0 && <b>{n}</b>}</span>
              </div>
              <small>{i === 7 ? '8+' : i + 1} B</small>
            </div>
          ))}
        </div>
      </article>
    </div>
  )
}

export default function Lab({ text, setText, active, ...props }: Props & { active: boolean }) {
  const { encoding, notify } = props
  const value = active ? text : ''
  const [exporting, setExporting] = useState(false)
  const results = [
    useAnalysis(value, 'o200k_base', encoding === 'o200k_base' ? previewLimit : 0),
    useAnalysis(value, 'cl100k_base', encoding === 'cl100k_base' ? previewLimit : 0),
    useAnalysis(value, 'p50k_base', encoding === 'p50k_base' ? previewLimit : 0),
  ]
  const { data, error, retry } = results[encodings.indexOf(encoding)]
  const counts = results.map((r) => r.data?.count)
  async function exportData(type: 'json' | 'csv') {
    if (!data || exporting) return
    setExporting(true)
    try {
      const { tokens, count } = data.truncated ? await analyze(text, encoding, data.count) : data
      const output =
        type === 'json'
          ? { encoding, text, count, tokens }
          : csv([
              ['index', 'id', 'text_json', 'hex', 'start_utf16', 'end_utf16'],
              ...tokens.map((t, i) => [
                i + 1,
                t.id,
                JSON.stringify(t.text),
                readHex(t.bytes),
                t.start,
                t.end,
              ]),
            ])
      download('lab', type, output)
    } catch {
      notify('导出失败，请尝试缩短文本')
    } finally {
      setExporting(false)
    }
  }
  return (
    <>
      <Heading
        {...props}
        title="分词实验室"
        exportData={exportData}
        disabled={!data?.count || exporting}
      />
      {exporting && (
        <div className="toast" role="status">
          <ArrowDownToLine />
          正在导出全部 Token…
        </div>
      )}
      <Stats {...props} text={text} count={data?.count} />
      <div className="pair workspace">
        <Editor encoding={encoding} text={text} setText={setText} notify={notify} />
        <Viewer data={data} notify={notify} error={error} retry={retry} />
      </div>
      <Charts
        {...props}
        counts={counts}
        data={data}
        retry={() =>
          results.forEach((r) => {
            if (r.error) r.retry()
          })
        }
      />
    </>
  )
}
