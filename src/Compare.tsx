import { useDeferredValue, useMemo, useState } from 'react'
import {
  ArrowLeftRight,
  ArrowRight,
  Diff,
  RotateCcw,
  ScanText,
  Settings2,
  Trash2,
  Undo2,
} from 'lucide-react'
import { diffText } from './lib/diff'
import { afterDemo, beforeDemo, dollar, limit, nf, usage } from './lib/data'
import { csv, download } from './lib/files'
import { CopyButton, Heading, IconButton, type ViewProps } from './ui'
import { useAnalysis } from './useAnalysis'

export default function Compare({
  active,
  text,
  ...props
}: ViewProps & { active: boolean; text: string }) {
  const { encoding, notify, settings, configure } = props
  const [before, setBefore] = useState(beforeDemo)
  const [after, setAfter] = useState(afterDemo)
  const [previous, setPrevious] = useState<[string, string]>()
  function replace(nextA: string, nextB: string) {
    if (nextA === before && nextB === after) return
    setPrevious([before, after])
    setBefore(nextA)
    setAfter(nextB)
  }
  const [a, b] = [
    useAnalysis(active ? before : '', encoding),
    useAnalysis(active ? after : '', encoding),
  ]
  const stableA = useDeferredValue(before)
  const stableB = useDeferredValue(after)
  const edits = useMemo(() => (active ? diffText(stableA, stableB) : []), [active, stableA, stableB])
  const l = a.data?.count,
    r = b.data?.count
  const delta = l != null && r != null ? r - l : null
  const { budget, price } = settings
  const label =
    a.error || b.error
      ? '分词失败'
      : delta == null
        ? '计算中…'
        : delta === 0
          ? '用量相同'
          : (delta > 0 ? '增加 ' : '节省 ') + nf(Math.abs(delta)) + ' Tokens'
  function exportData(type: 'csv' | 'json') {
    if (l == null || r == null) return
    download(
      'compare',
      type,
      type === 'json'
        ? {
            encoding,
            settings,
            before: { text: before, count: l },
            after: { text: after, count: r },
            delta,
            edits: diffText(before, after),
          }
        : csv([
            ['version', 'encoding', 'count', 'text_json'],
            ['A', encoding, l, JSON.stringify(before)],
            ['B', encoding, r, JSON.stringify(after)],
          ]),
    )
  }
  return (
    <>
      <Heading
        {...props}
        title="提示词对比"
        exportData={exportData}
        disabled={delta == null || (!l && !r)}
      />
      <div className="card summary">
        <div>
          <div className="sub">
            版本 A <ArrowRight size={14} /> 版本 B
          </div>
          <strong className={delta == null || delta === 0 ? '' : delta < 0 ? 'success' : 'danger'}>
            {label}
          </strong>
          {!!l && !!delta && (
            <span className="percent">
              {delta > 0 ? '+' : '−'}
              {usage(Math.abs(delta), l)}
            </span>
          )}
        </div>
        <div className="tools">
          <button
            className="btn"
            onClick={() => {
              replace(text, text)
              notify('已将实验室文本载入两个版本')
            }}
          >
            <ScanText size={16} />
            载入实验室文本
          </button>
          <button
            className="btn"
            onClick={() => {
              replace(after, before)
            }}
          >
            <ArrowLeftRight size={16} />
            交换
          </button>
          {previous && (
            <IconButton
              icon={Undo2}
              label="撤销上次操作"
              onClick={() => {
                setBefore(previous[0])
                setAfter(previous[1])
                setPrevious(undefined)
              }}
            />
          )}
          <IconButton
            icon={RotateCcw}
            label="重置为示例"
            onClick={() => {
              replace(beforeDemo, afterDemo)
            }}
          />
        </div>
      </div>
      <div className="pair workspace compare">
        {[
          { name: 'A', value: before, change: setBefore, result: a },
          { name: 'B', value: after, change: setAfter, result: b },
        ].map(({ name, value, change, result }) => {
          const count = result.data?.count
          return (
            <article key={name} className="card editor">
              <div className="panel-head">
                <h2>
                  版本 {name}
                  <span className="tag">{count == null ? '…' : nf(count)} Tokens</span>
                </h2>
                <div className="tools">
                  <CopyButton content={value} label={'复制版本 ' + name} notify={notify} />
                  <IconButton
                    icon={Trash2}
                    label={'清空版本 ' + name}
                    disabled={!value}
                    onClick={() => (name === 'A' ? replace('', after) : replace(before, ''))}
                  />
                </div>
              </div>
              <textarea
                aria-label={'版本 ' + name}
                value={value}
                spellCheck={false}
                placeholder="输入提示词…"
                onChange={(e) => {
                  const s = e.target.value
                  if (s.length <= limit) {
                    setPrevious(undefined)
                    change(s)
                  } else notify('文本超过 ' + nf(limit) + ' 个 UTF-16 单元')
                }}
              />
              <div className="panel-foot">
                {result.error ? (
                  <button className="link-btn" onClick={result.retry}>
                    编码失败，点击重试
                  </button>
                ) : (
                  <>
                    <span className={count != null && count > budget ? 'danger' : ''}>
                      上下文占用 {count == null ? '—' : usage(count, budget)}
                    </span>
                    <button className="link-btn" title="设置单价与预算" onClick={configure}>
                      预估输入费用 {count == null ? '—' : dollar(count, price)} <Settings2 size={14} />
                    </button>
                  </>
                )}
              </div>
            </article>
          )
        })}
      </div>
      <article className="card diff">
        <div className="panel-head">
          <h2>
            <Diff />
            文本差异
          </h2>
          <div className="legend">
            <span className="remove">删除</span>
            <span className="add">新增</span>
          </div>
        </div>
        <div className="diff-copy" data-testid="diff">
          {before === after ? (
            <span className="sub">两个版本的文本完全相同。</span>
          ) : (
            edits.map(({ text, type }, i) => (
              <span key={i} className={type}>
                {text}
              </span>
            ))
          )}
        </div>
      </article>
    </>
  )
}
