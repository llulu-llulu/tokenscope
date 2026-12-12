import { useState, useEffect } from 'react'
import { Scissors, Settings2 } from 'lucide-react'
import { analyze } from './engine/client'
import { fitPrefix, type Fit } from './lib/fit'
import { nf } from './lib/data'
import { Dialog, CopyButton, type ViewProps } from './ui'

type Props = Pick<ViewProps, 'notify' | 'configure' | 'settings' | 'encoding'> & {
  text: string
  count: number
  apply: (value: string) => void
}

function FitDialog({
  text,
  count,
  settings: { inputBudget },
  encoding,
  apply,
  notify,
  close,
}: Props & { close: () => void }) {
  const [result, setResult] = useState<Fit>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const task = new AbortController()
    const { signal } = task
    fitPrefix(text, inputBudget, (value, limit, offset) =>
      analyze(value, encoding, limit, signal, offset),
    )
      .then((data) => {
        if (!signal.aborted) setResult(data)
      })
      .catch(() => {
        if (!signal.aborted) setFailed(true)
      })
    return () => task.abort()
  }, [text, encoding, inputBudget])
  return (
    <Dialog title="按预算截取" close={close}>
      <div className="fit-view">
        {failed ? (
          <p role="alert">无法计算截取位置。请检查浏览器是否支持 Intl.Segmenter。</p>
        ) : !result ? (
          <p role="status">正在核对截取后的 Token 数…</p>
        ) : !result.text ? (
          <p role="status">当前预算无法保留第一个完整字符。请增加输入预算或减少预留。</p>
        ) : (
          <>
            <div className="row">
              <strong>
                {nf(count)} → {nf(result.count)} Tokens
              </strong>
              <CopyButton content={result.text} label="复制截取结果" notify={notify} />
            </div>
            <p>
              只保留从开头到预算范围内的文字，尾部将被删除。句子、代码或 JSON 可能不完整，请检查结尾。
            </p>
            <textarea
              aria-label="截取预览"
              readOnly
              value={result.text}
              ref={(el) => {
                if (el) el.scrollTop = el.scrollHeight
              }}
            />
          </>
        )}
        <div className="tools">
          <button className="btn" onClick={close}>
            取消
          </button>
          <button
            className="btn primary"
            disabled={!result?.text}
            onClick={() => {
              if (result?.text) {
                apply(result.text)
                close()
              }
            }}
          >
            应用到输入框
          </button>
        </div>
      </div>
    </Dialog>
  )
}

export default function Budget(props: Props & { pending: boolean }) {
  const { count, settings, configure, pending } = props
  const { budget, inputBudget, reserve } = settings
  const [preview, show] = useState(false)
  const remaining = inputBudget - count
  if (!reserve && remaining > budget * 0.2) return null
  return (
    <div className="budget-band card" aria-busy={pending}>
      {pending && <div className="budget-loading">正在计算输入预算…</div>}
      <div className="budget-details" aria-hidden={pending}>
        <strong className={remaining < 0 ? 'danger' : ''}>
          {remaining < 0 ? '超出输入预算 ' : '可再输入 '}
          {nf(Math.abs(remaining))} Tokens
        </strong>
        <span>
          已输入 {nf(count)} · 预留 {nf(reserve)} · 总预算 {nf(budget)}
        </span>
      </div>
      <div className="budget-meter" aria-hidden="true">
        <div
          className={remaining < 0 ? 'excess' : ''}
          style={{ width: Math.min(count / budget, 1) * 100 + '%' }}
        />
        <span style={{ width: (reserve / budget) * 100 + '%' }} />
      </div>
      <div className="tools">
        {remaining < 0 && inputBudget > 0 && (
          <button className="btn" disabled={pending} onClick={() => show(true)}>
            <Scissors size={15} />
            按预算截取
          </button>
        )}
        <button className="link-btn" onClick={configure}>
          <Settings2 size={15} />
          调整预算
        </button>
      </div>
      {preview && !pending && <FitDialog {...props} close={() => show(false)} />}
    </div>
  )
}
