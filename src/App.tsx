import { useEffect, useState } from 'react'
import { CircleHelp, Files, GitCompareArrows, Moon, ScanText, ShieldCheck, Sun } from 'lucide-react'
import { Help, IconButton, SettingsModal, type Settings } from './ui'
import type { Encoding } from './engine/types'
import { examples } from './lib/data'
import Lab from './Lab'
import Compare from './Compare'
import Batch from './Batch'

const pages = [
  { id: 'lab', name: '分词实验室', icon: ScanText, view: Lab },
  { id: 'compare', name: '提示词对比', icon: GitCompareArrows, view: Compare },
  { id: 'batch', name: '批量分析', icon: Files, view: Batch },
]
function activePage() {
  return pages.find((p) => p.id === location.hash.slice(1)) ?? pages[0]
}
function prefs() {
  try {
    const p = JSON.parse(localStorage.getItem('tokenscope:preferences') || '{}')
    if (
      Number.isInteger(p.budget) &&
      p.budget >= 1 &&
      p.budget <= 1e8 &&
      Number.isFinite(p.price) &&
      p.price >= 0 &&
      p.price <= 1e6
    )
      return { dark: p.dark === true, budget: p.budget as number, price: p.price as number }
  } catch {
    /* Settings are optional in storage-restricted contexts. */
  }
  return { dark: false, budget: 128000, price: 2.5 }
}
export default function App() {
  const [page, setPage] = useState(activePage)
  const [encoding, setEncoding] = useState<Encoding>('o200k_base')
  const [text, setText] = useState(examples.中英混合)
  const [settings, setSettings] = useState<Settings>(() => {
    const { budget, price } = prefs()
    return { budget, price }
  })
  const [dark, setDark] = useState(() => prefs().dark)
  const [modal, setModal] = useState<'settings' | 'help'>()
  const [notice, setNotice] = useState<{ note: string }>()

  useEffect(() => {
    const change = () => {
      const p = activePage()
      setPage(p)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    document.title = 'TokenScope · ' + page.name
  }, [page])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    try {
      localStorage.setItem('tokenscope:preferences', JSON.stringify({ ...settings, dark }))
    } catch {
      /* optional */
    }
  }, [settings, dark])
  useEffect(() => {
    const timer = setTimeout(() => setNotice(undefined), 2800)
    return () => clearTimeout(timer)
  }, [notice])
  const close = () => setModal(undefined)
  const notify = (note: string) => setNotice({ note })
  const props = { encoding, setEncoding, settings, configure: () => setModal('settings'), notify }
  return (
    <>
      <header className="main-header">
        <div className="wrap nav-wrap">
          <a href="#lab" className="logo">
            <img src={import.meta.env.VITE_LOGO_URL ?? './logo.svg'} width={34} height={34} alt="" />
            TokenScope
          </a>
          <nav aria-label="工具">
            {pages.map(({ id, name, icon: Icon }) => (
              <a href={'#' + id} key={id} aria-current={id === page.id ? 'page' : undefined}>
                <Icon size={17} />
                {name}
              </a>
            ))}
          </nav>
          <div className="utilities">
            <button className="privacy" onClick={() => setModal('help')} title="了解数据处理方式">
              <ShieldCheck size={16} />
              本地运行
            </button>
            <IconButton
              icon={dark ? Sun : Moon}
              label={dark ? '切换浅色模式' : '切换深色模式'}
              onClick={() => setDark(!dark)}
            />
            <IconButton icon={CircleHelp} label="使用帮助" onClick={() => setModal('help')} />
          </div>
        </div>
      </header>
      <main className="wrap">
        {pages.map(({ id, view: View }) => (
          <section key={id} hidden={id !== page.id}>
            <View {...props} text={text} setText={setText} active={id === page.id} />
          </section>
        ))}
      </main>
      {modal === 'settings' && (
        <SettingsModal
          settings={settings}
          onSave={(v) => {
            setSettings(v)
            notify('预算设置已保存')
          }}
          close={close}
        />
      )}
      {modal === 'help' && <Help close={close} />}
      {notice && (
        <div role="status" className="toast">
          {notice.note}
        </div>
      )}
    </>
  )
}
