import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Bot,
  CalendarDays,
  CheckSquare,
  ClipboardList,
  CornerDownLeft,
  FileQuestion,
  FileText,
  FolderKanban,
  Gamepad2,
  Globe,
  Hash,
  History,
  LayoutDashboard,
  LayoutGrid,
  Megaphone,
  Package,
  Plus,
  Presentation,
  Rocket,
  Search,
  Ticket,
  User,
  Vote,
  CircleUserRound,
  Coins,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { plainText } from '../lib/markdown'
import { useAllTags } from '../lib/mentions'

interface Hit {
  kind: string
  id: string
  title: string
  subtitle: string | null
  path: string
}

const kindInfo: Record<string, { label: string; icon: LucideIcon }> = {
  page: { label: '頁面與動作', icon: CornerDownLeft },
  tag: { label: '標籤', icon: Hash },
  project: { label: '活動專案', icon: FolderKanban },
  todo: { label: '待辦', icon: ClipboardList },
  event: { label: '行程', icon: CalendarDays },
  post: { label: '文章', icon: FileText },
  survey: { label: '問卷', icon: FileQuestion },
  poll: { label: '投票', icon: Vote },
  registration: { label: '報名者', icon: Ticket },
  team: { label: 'Game Jam 作品', icon: Gamepad2 },
  equipment: { label: '器材', icon: Package },
  member: { label: '夥伴', icon: User },
  txn: { label: '收支', icon: Wallet },
}
const order = Object.keys(kindInfo)

const pages: (Hit & { icon: LucideIcon; keywords: string })[] = [
  {
    kind: 'page',
    id: 'home',
    title: '總覽',
    subtitle: null,
    path: '',
    icon: LayoutDashboard,
    keywords: 'home dashboard 首頁',
  },
  {
    kind: 'page',
    id: 'features',
    title: '所有功能',
    subtitle: '用縮圖找功能',
    path: 'features',
    icon: LayoutGrid,
    keywords: 'features menu 功能 縮圖 導覽 選單',
  },
  { kind: 'page', id: 'news', title: '最新消息', subtitle: null, path: 'news', icon: Megaphone, keywords: 'news 公告' },
  {
    kind: 'page',
    id: 'ai',
    title: '工具人 AI',
    subtitle: '問夜城的事',
    path: 'ai',
    icon: Bot,
    keywords: 'ai chat bot 問答 機器人 助理 提問',
  },
  {
    kind: 'page',
    id: 'projects',
    title: '活動專案',
    subtitle: null,
    path: 'projects',
    icon: FolderKanban,
    keywords: 'project 活動',
  },
  {
    kind: 'page',
    id: 'todos',
    title: '待辦',
    subtitle: null,
    path: 'todos',
    icon: CheckSquare,
    keywords: 'todo task 任務',
  },
  {
    kind: 'page',
    id: 'calendar',
    title: '行事曆',
    subtitle: null,
    path: 'calendar',
    icon: CalendarDays,
    keywords: 'calendar 行程',
  },
  {
    kind: 'page',
    id: 'boards',
    title: '白板',
    subtitle: '無限畫布，一起編輯',
    path: 'boards',
    icon: Presentation,
    keywords: 'whiteboard board miro 白板 便利貼 流程圖 畫布',
  },
  {
    kind: 'page',
    id: 'ledger',
    title: '記帳',
    subtitle: null,
    path: 'ledger',
    icon: Wallet,
    keywords: 'ledger 收支 帳',
  },
  {
    kind: 'page',
    id: 'equipment',
    title: '器材借用',
    subtitle: null,
    path: 'equipment',
    icon: Package,
    keywords: 'equipment 借 器材',
  },
  { kind: 'page', id: 'polls', title: '投票', subtitle: null, path: 'polls', icon: Vote, keywords: 'poll vote 投票' },
  {
    kind: 'page',
    id: 'surveys',
    title: '問卷',
    subtitle: null,
    path: 'surveys',
    icon: FileQuestion,
    keywords: 'survey form 問卷 表單',
  },
  {
    kind: 'page',
    id: 'works',
    title: '作品牆',
    subtitle: null,
    path: 'works',
    icon: Gamepad2,
    keywords: 'works game jam 作品 投稿',
  },
  {
    kind: 'page',
    id: 'activity',
    title: '編輯紀錄',
    subtitle: '誰在什麼時候做了什麼',
    path: 'activity',
    icon: History,
    keywords: 'activity audit log 操作紀錄 歷史',
  },
  {
    kind: 'page',
    id: 'changelog',
    title: '開發日誌',
    subtitle: '版本與更新內容',
    path: 'changelog',
    icon: Rocket,
    keywords: 'changelog version 版本 更新',
  },
  {
    kind: 'page',
    id: 'street',
    title: '夜城街道',
    subtitle: '小遊戲',
    path: 'street',
    icon: Gamepad2,
    keywords: 'game street 遊戲 街道',
  },
  {
    kind: 'page',
    id: 'coins',
    title: '夜幣',
    subtitle: '簽到、任務與商店',
    path: 'coins',
    icon: Coins,
    keywords: 'coin shop 夜幣 簽到 任務 商店 周邊',
  },
  {
    kind: 'page',
    id: 'me',
    title: '個人頁面',
    subtitle: '我的資訊與夜幣',
    path: 'me',
    icon: CircleUserRound,
    keywords: 'me profile 我 夜幣 coin 個人',
  },
  {
    kind: 'page',
    id: 'site',
    title: '公開官網',
    subtitle: '訪客看到的頁面',
    path: 'site',
    icon: Globe,
    keywords: 'site 官網 public',
  },
  {
    kind: 'page',
    id: 'new-txn',
    title: '記一筆',
    subtitle: '新增收支',
    path: 'ledger?new=1',
    icon: Plus,
    keywords: 'new 新增 支出 收入',
  },
]

/** 全站搜尋（Ctrl+K / ⌘K） */
export default function CommandPalette({
  open,
  initial,
  onClose,
}: {
  open: boolean
  initial: string
  onClose: () => void
}) {
  const navigate = useNavigate()
  const [q, setQ] = useState(initial)
  const [hits, setHits] = useState<Hit[]>([])
  const [loading, setLoading] = useState(false)
  const [index, setIndex] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const tags = useAllTags()

  useEffect(() => {
    if (!open) return
    setQ(initial)
    setIndex(0)
    setTimeout(() => input.current?.select(), 0)
  }, [open, initial])

  // 輸入停 200ms 再查
  useEffect(() => {
    const term = q.trim()
    if (!open || !term || term === '#') {
      setHits([])
      setLoading(false)
      return
    }
    setLoading(true)
    let alive = true
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc('search_all', { q: term, lim: 6 })
      if (!alive) return
      setHits(error ? [] : ((data as Hit[]) ?? []))
      setLoading(false)
    }, 200)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [q, open])

  const results = useMemo(() => {
    const term = q.trim().toLowerCase()
    const pageHits = pages.filter(
      (p) => !term || p.title.toLowerCase().includes(term) || p.keywords.toLowerCase().includes(term),
    )
    const tagTerm = term.replace(/^#/, '')
    const tagHits: Hit[] =
      term.startsWith('#') || !term
        ? tags
            .filter((t) => !tagTerm || t.toLowerCase().includes(tagTerm))
            .filter((t) => t.toLowerCase() !== tagTerm)
            .slice(0, term ? 6 : 8)
            .map((t) => ({ kind: 'tag', id: t, title: `#${t}`, subtitle: null, path: '' }))
        : []
    const all = [...(term.startsWith('#') ? [] : pageHits), ...tagHits, ...hits]
    return all.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
  }, [q, hits, tags])

  useEffect(() => setIndex(0), [results.length, q])

  useEffect(() => {
    list.current?.querySelector(`[data-i="${index}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [index])

  if (!open) return null

  const choose = (h: Hit | undefined) => {
    if (!h) return
    if (h.kind === 'tag') {
      setQ(`#${h.id}`)
      input.current?.focus()
      return
    }
    onClose()
    navigate('/' + h.path)
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setIndex((i) => Math.min(i + 1, results.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setIndex((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(results[index])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }

  let lastKind = ''
  return (
    <div className="modal-backdrop palette-backdrop" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-label="搜尋" onMouseDown={(e) => e.stopPropagation()}>
        <label className="palette-input">
          <Search size={18} className="muted" />
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder="搜尋活動、待辦、行程、文章、問卷、器材、報名者…  輸入 # 找標籤"
            aria-label="搜尋"
          />
          <kbd>Esc</kbd>
        </label>
        <div className="palette-list" ref={list}>
          {results.length === 0 && (
            <div className="palette-empty muted">
              {loading ? '搜尋中…' : q.trim() ? `找不到「${q.trim()}」` : '輸入關鍵字開始搜尋'}
            </div>
          )}
          {results.map((h, i) => {
            const info = kindInfo[h.kind] ?? kindInfo.page
            const Icon = (h.kind === 'page' && pages.find((p) => p.id === h.id)?.icon) || info.icon
            const head = h.kind !== lastKind
            lastKind = h.kind
            return (
              <div key={`${h.kind}-${h.id}`}>
                {head && <div className="palette-group">{info.label}</div>}
                <button
                  data-i={i}
                  className={`palette-item ${i === index ? 'on' : ''}`}
                  onMouseMove={() => setIndex(i)}
                  onClick={() => choose(h)}
                >
                  <Icon size={16} className="muted" />
                  <span className="palette-title">{h.title}</span>
                  {h.subtitle && <span className="palette-sub">{plainText(h.subtitle)}</span>}
                </button>
              </div>
            )
          })}
          {loading && results.length > 0 && <div className="palette-empty muted small-text">搜尋中…</div>}
        </div>
        <div className="palette-foot muted">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> 選擇
          </span>
          <span>
            <kbd>Enter</kbd> 開啟
          </span>
          <span>
            <kbd>#</kbd> 搜尋標籤
          </span>
        </div>
      </div>
    </div>
  )
}
