import { Fragment, memo, useState, useEffect, useRef, type KeyboardEvent } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  Hash,
  MousePointer2,
  PanelTop,
  Pin,
  X,
} from 'lucide-react'
import { CopyButton, IconButton, type Notify } from './ui'
import type { Analysis, Token, Encoding } from './engine/types'
import { nf, readHex, previewLimit } from './lib/data'
import { useAnalysis } from './useAnalysis'
type Mode = '分词' | 'ID' | '字节'
const modes: Mode[] = ['分词', 'ID', '字节']

function showToken(t: Token, mode: Mode) {
  if (mode === 'ID') return String(t.id)
  if (mode === '字节') return readHex(t.bytes)
  if (!t.text) return '◌'
  if (/^ +$/.test(t.text)) return '·'.repeat(t.text.length)
  return t.text.replaceAll('\t', '⇥').replaceAll('\r', '␍').replaceAll('\n', '↵')
}

function TokenList({
  data,
  mode,
  offset,
  target,
  go,
}: {
  data: Analysis
  mode: Mode
  offset: number
  target?: number
  go: (index: number) => void
}) {
  const { tokens } = data
  const [pinned, pin] = useState<number | undefined>(target)
  const [hover, point] = useState<number>()
  const index = pinned ?? hover
  const current = index == null ? undefined : tokens[index]
  return (
    <>
      <TokenButtons
        target={target}
        offset={offset}
        go={go}
        data={data}
        mode={mode}
        pinned={pinned}
        pin={pin}
        point={point}
      />
      <div className="panel-foot detail">
        {current ? (
          <>
            <span className="identifier" title={'UTF-16 [' + current.start + ', ' + current.end + ')'}>
              {pinned != null ? <Pin size={14} /> : <Hash size={14} />}
              {nf((index ?? 0) + offset + 1)}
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
  target,
  offset,
  go,
  pin,
  point,
}: {
  data: Analysis
  mode: Mode
  target?: number
  offset: number
  go: (index: number) => void
  pinned?: number
  pin: (i?: number) => void
  point: (i?: number) => void
}) {
  const { tokens } = data
  const pane = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (target != null)
      pane.current?.querySelector<HTMLButtonElement>('[data-index="' + target + '"]')?.focus()
  }, [target])
  useEffect(() => {
    if (pinned != null)
      pane.current
        ?.querySelector('[aria-pressed="true"]')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [mode, pinned])
  const [focusIndex, setFocusIndex] = useState(0)
  function onKey(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    if (e.key === 'Escape') pin(undefined)
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      const next = i + (e.key === 'ArrowRight' ? 1 : -1)
      if (next < 0 || next >= tokens.length) {
        if (offset + next >= 0 && offset + next < data.count) go(offset + next)
        return
      }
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
        ref={pane}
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
                aria-label={'第 ' + (offset + i + 1) + ' 个 Token，ID ' + token.id + '，' + label}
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
      </div>
    </>
  )
})

type Destination = { offset: number; target?: number }

function Pager({
  offset,
  count,
  change,
}: {
  offset: number
  count: number
  change: (position: Destination) => void
}) {
  const last = Math.min(offset + previewLimit, count)
  return (
    <div className="token-pager">
      <div className="pager-range">
        <IconButton
          icon={ChevronLeft}
          label="上一页"
          disabled={offset === 0}
          onClick={() => change({ offset: offset - previewLimit })}
        />
        <span aria-live="polite">
          {nf(offset + 1)}–{nf(last)} / {nf(count)}
        </span>
        <IconButton
          icon={ChevronRight}
          label="下一页"
          disabled={last === count}
          onClick={() => change({ offset: last })}
        />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const input = e.currentTarget.elements.namedItem('position') as HTMLInputElement
          const index = input.valueAsNumber - 1
          change({
            offset: Math.floor(index / previewLimit) * previewLimit,
            target: index % previewLimit,
          })
          input.value = ''
        }}
      >
        <input
          name="position"
          type="number"
          inputMode="numeric"
          aria-label="Token 序号"
          min={1}
          max={count}
          step={1}
          required
          placeholder="跳到序号"
        />
        <button className="icon-btn" type="submit" aria-label="跳转至 Token" title="跳转至 Token">
          <ArrowRight size={15} />
        </button>
      </form>
    </div>
  )
}
type Props = {
  data?: Analysis
  encoding: Encoding
  text: string
  notify: Notify
  error?: string
  retry: () => void
}
export default function Viewer({ data: first, encoding, text, notify, error, retry }: Props) {
  const [mode, setMode] = useState<Mode>('分词')
  const [page, choose] = useState<Destination>({ offset: 0 })
  // The first page is already available from Lab. Fetch just the requested slice on later pages.
  const [revision, bump] = useState(0)
  useEffect(() => {
    choose({ offset: 0 })
  }, [text, encoding])
  const { offset, target } = page
  const next = useAnalysis(offset && first ? text : '', encoding, previewLimit, offset)
  const data = offset ? next.data : first
  const failure = error ?? (offset ? next.error : undefined)
  function change(pos: Destination) {
    choose(pos)
    bump((n) => n + 1)
  }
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
          <CopyButton
            label={first?.truncated ? '复制本页' + mode : '复制' + mode + '预览'}
            content={copy}
            notify={notify}
          />
        </div>
      </div>
      {first?.truncated && <Pager count={first.count} offset={offset} change={change} />}
      {data?.tokens.length ? (
        <TokenList
          key={revision}
          data={data}
          mode={mode}
          offset={offset}
          target={target}
          go={(index) =>
            change({
              offset: Math.floor(index / previewLimit) * previewLimit,
              target: index % previewLimit,
            })
          }
        />
      ) : (
        <div className="placeholder" role="status">
          {failure ? (
            <>
              {failure}
              <button className="btn" onClick={error ? retry : next.retry}>
                重试
              </button>
            </>
          ) : first?.count === 0 ? (
            '输入文本后，分词结果会出现在这里。'
          ) : (
            '正在分析…'
          )}
        </div>
      )}
    </article>
  )
}
