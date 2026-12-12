import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { Check, ChevronDown, Copy, Download, Layers3, X, type LucideIcon } from 'lucide-react'
import type { Encoding } from './engine/types'
import { makeSettings, type Settings } from './lib/settings'
import { encodings, vocabHint, nf } from './lib/data'

export type Notify = (note: string) => void
export type { Settings } from './lib/settings'
export type ViewProps = {
  encoding: Encoding
  setEncoding: (value: Encoding) => void
  settings: Settings
  configure: () => void
  notify: Notify
}
export function IconButton({
  label,
  icon: Icon,
  className = '',
  ...props
}: { label: string; icon: LucideIcon } & ComponentProps<'button'>) {
  return (
    <button
      className={'icon-btn ' + className}
      type="button"
      aria-label={label}
      title={label}
      {...props}
    >
      <Icon size={17} />
    </button>
  )
}
export function CopyButton({
  content,
  label,
  notify,
}: {
  content: string
  label: string
  notify: Notify
}) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (done) {
      const t = setTimeout(() => setDone(false), 1500)
      return () => clearTimeout(t)
    }
  }, [done])
  return (
    <IconButton
      icon={done ? Check : Copy}
      label={label}
      disabled={!content}
      className={done ? 'success' : ''}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(content)
          setDone(true)
          notify('已复制到剪贴板')
        } catch {
          notify('无法访问剪贴板，请手动复制')
        }
      }}
    />
  )
}
type Item = { label: string; hint?: string; active?: boolean; onClick: () => void }
export function Menu({
  title,
  icon: Icon,
  items,
  className = '',
  disabled = false,
  label = title,
}: {
  title: string
  icon?: LucideIcon
  items: Item[]
  className?: string
  disabled?: boolean
  label?: string
}) {
  const [open, setOpen] = useState(false)
  const el = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: Event) => {
      if (!el.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])
  return (
    <div
      ref={el}
      className={'menu ' + className}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setOpen(false)
          trigger.current?.focus()
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          if (!open) {
            setOpen(true)
            return
          }
          const btns = Array.from(el.current!.querySelectorAll<HTMLButtonElement>('.menu-list button'))
          const idx = btns.findIndex((b) => b === document.activeElement)
          btns[
            idx === -1
              ? e.key === 'ArrowUp'
                ? btns.length - 1
                : 0
              : (idx + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length
          ]?.focus()
        }
      }}
    >
      <button
        ref={trigger}
        aria-label={label}
        disabled={disabled}
        className="btn"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {Icon && <Icon size={16} />}
        <span>{title}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="menu-list">
          {items.map((item) => (
            <button
              key={item.label}
              className={item.active ? 'selected' : ''}
              onClick={() => {
                setOpen(false)
                trigger.current?.focus()
                item.onClick()
              }}
            >
              <span>
                {item.label}
                {item.hint && <small>{item.hint}</small>}
              </span>
              {item.active && <Check size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function Heading({
  title,
  encoding,
  setEncoding,
  exportData,
  disabled,
}: Pick<ViewProps, 'encoding' | 'setEncoding'> & {
  title: string
  exportData: (type: 'csv' | 'json') => void
  disabled: boolean
}) {
  return (
    <div className="heading">
      <h1>{title}</h1>
      <div className="tools">
        <Menu
          title={encoding}
          icon={Layers3}
          label={'选择编码，当前 ' + encoding}
          className="encoding"
          items={encodings.map((e) => ({
            label: e,
            hint: vocabHint[e],
            active: e === encoding,
            onClick: () => setEncoding(e),
          }))}
        />
        <Menu
          title="导出结果"
          icon={Download}
          disabled={disabled}
          className="primary"
          items={(['json', 'csv'] as const).map((f) => ({
            label: '导出 ' + f.toUpperCase(),
            onClick: () => exportData(f),
          }))}
        />
      </div>
    </div>
  )
}

export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const el = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const modal = el.current!
    modal.showModal()
    return () => modal.close()
  }, [])
  return (
    <dialog
      ref={el}
      aria-labelledby="dialog-heading"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="dialog-inner">
        <div className="row">
          <h2 id="dialog-heading">{title}</h2>
          <IconButton icon={X} label="关闭" onClick={close} />
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function SettingsModal({
  settings,
  onSave,
  close,
}: {
  settings: Settings
  onSave: (v: Settings) => void
  close: () => void
}) {
  const [budget, setBudget] = useState(String(settings.budget))
  const [reserve, setReserve] = useState(String(settings.reserve))
  const remaining = Number(budget) - Number(reserve)
  const [price, setPrice] = useState(String(settings.price))
  return (
    <Dialog title="预算设置" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSave(makeSettings(Number(budget), Number(reserve), Number(price)))
          close()
        }}
      >
        <label>
          上下文预算（Tokens）
          <input
            autoFocus
            type="number"
            min={1}
            max={100000000}
            required
            step="1"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
          />
        </label>
        <div className="presets">
          {[8192, 32768, 128000, 200000, 1000000].map((n) => (
            <button
              type="button"
              className={'btn ' + (Number(budget) === n ? 'selected' : '')}
              key={n}
              onClick={() => setBudget(String(n))}
            >
              {n === 1000000 ? '1M' : n.toLocaleString('en-US')}
            </button>
          ))}
        </div>
        <label>
          预留给输出和系统消息（Tokens）
          <input
            type="number"
            min={0}
            max={Math.max(0, Number(budget))}
            required
            step={1}
            value={reserve}
            onChange={(e) => setReserve(e.target.value)}
            aria-describedby="input-room"
          />
        </label>
        <div
          className={remaining < 0 ? 'reserve-info danger' : 'reserve-info'}
          id="input-room"
          aria-live="polite"
        >
          {remaining < 0 ? (
            '预留数量不能超过上下文预算'
          ) : budget && reserve && Number.isInteger(remaining) ? (
            <>
              可用输入预算 <strong>{nf(remaining)} Tokens</strong>
            </>
          ) : (
            '请填写完整的整数预算'
          )}
        </div>
        <label>
          每百万输入 Token 单价（美元）
          <input
            type="number"
            min="0"
            max="1000000"
            step="0.000001"
            required
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
        <p>单价和预算由你设定，默认值仅为演示。估算只包含输入正文，不含消息封装、缓存折扣和输出费用。</p>
        <button className="btn primary">保存设置</button>
      </form>
    </Dialog>
  )
}

export function Help({ close }: { close: () => void }) {
  return (
    <Dialog title="关于 TokenScope" close={close}>
      <h3>分词是怎么计算的？</h3>
      <p>
        文本由 gpt-tokenizer 按所选词表在浏览器中编码。字符数按 Unicode
        码点计算，空格和换行也计入。标记字符串按普通文本处理。结果不包含系统提示、工具定义或对话格式，也无法读取账号剩余额度。
      </p>
      <h3>怎样查看原始字节？</h3>
      <p>
        颜色只用于区分相邻 Token。点选色块固定详情，用左右方向键切换。一个字符可能跨越多个
        Token，前面的字节片段用 ◌ 表示，完整字符出现在最后一段。↵ 表示换行。超过 2,000 个 Token
        后可翻页或跳到指定序号，长度分布始终统计全文。
      </p>
      <h3>数据会去哪里？</h3>
      <p>
        文本和文件只在当前页面内存中处理，刷新即清空。仅主题与预算偏好保存在浏览器中。分词实验室和提示词对比的导出文件包含原文，请妥善保管。
      </p>
    </Dialog>
  )
}
