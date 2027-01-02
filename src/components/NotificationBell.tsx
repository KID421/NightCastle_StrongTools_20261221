import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AtSign,
  Bell,
  ChartColumn,
  BellRing,
  CheckCheck,
  ClipboardList,
  FolderKanban,
  Megaphone,
  Package,
  Ticket,
  Vote,
  Wallet,
  FileQuestion,
  Coins,
  Joystick,
  Gift,
  UserSearch,
  type LucideIcon,
} from 'lucide-react'
import { supabase, type AppNotification } from '../lib/supabase'
import { useRealtime } from '../lib/realtime'
import { usePopover } from '../lib/popover'
import { plainText } from '../lib/markdown'

const kinds: Record<string, { icon: LucideIcon; color: string }> = {
  todo_assigned: { icon: ClipboardList, color: '#f2a93b' },
  mention: { icon: AtSign, color: '#8b7cff' },
  project_lead: { icon: FolderKanban, color: '#8b7cff' },
  news: { icon: Megaphone, color: '#5fb3ff' },
  reimbursed: { icon: Wallet, color: '#3ec47e' },
  registration: { icon: Ticket, color: '#2e8fe0' },
  equipment: { icon: Package, color: '#e8735a' },
  survey: { icon: FileQuestion, color: '#c77dff' },
  coins: { icon: Coins, color: '#f5c451' },
  event_report: { icon: ChartColumn, color: '#8b7cff' },
  work: { icon: Joystick, color: '#ff8ac2' },
  shop: { icon: Gift, color: '#f5c451' },
  suggestion: { icon: Megaphone, color: '#f2a93b' },
  resident: { icon: FolderKanban, color: '#3ec47e' },
  reminder: { icon: ClipboardList, color: '#f0746b' },
  newcomers: { icon: UserSearch, color: '#f2a93b' },
  poll: { icon: Vote, color: '#2ec4b6' },
}

export function timeAgo(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return '剛剛'
  if (s < 3600) return `${Math.floor(s / 60)} 分鐘前`
  if (s < 86400) return `${Math.floor(s / 3600)} 小時前`
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} 天前`
  return new Date(iso).toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric' })
}

/** 站內通知資料：Layout 只建立一份，給桌面版與手機版的鈴鐺共用 */
export function useNotifications(userId: string | undefined) {
  const [items, setItems] = useState<AppNotification[]>([])
  const [ready, setReady] = useState(false)
  const lastId = useRef<number | null>(null)

  const load = useCallback(async () => {
    if (!userId) return
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(40)
    if (error) return setReady(true) // 還沒跑 0016 時不要一直報錯
    const rows = (data as AppNotification[]) ?? []
    // 分頁在背景時，有新通知就跳系統通知（使用者有允許才會）
    const newest = rows[0]?.id ?? null
    if (lastId.current !== null && newest !== null && newest > lastId.current && document.hidden) {
      for (const n of rows.filter((r) => r.id > lastId.current! && !r.read_at).slice(0, 3)) {
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification(n.title, { body: plainText(n.body) || undefined, icon: './icons/icon-192.png', tag: `nc-${n.id}` })
        }
      }
    }
    if (newest !== null) lastId.current = Math.max(lastId.current ?? 0, newest)
    else lastId.current ??= 0
    setItems(rows)
    setReady(true)
  }, [userId])

  useEffect(() => {
    void load()
  }, [load])
  useRealtime('notifications', load)

  const unread = items.filter((n) => !n.read_at).length

  useEffect(() => {
    const base = document.title.replace(/^\(\d+\+?\) /, '')
    document.title = unread ? `(${unread > 9 ? '9+' : unread}) ${base}` : base
  }, [unread])

  const markRead = async (ids: number[]) => {
    if (!ids.length) return
    const now = new Date().toISOString()
    setItems((prev) => prev.map((n) => (ids.includes(n.id) ? { ...n, read_at: now } : n)))
    await supabase.from('notifications').update({ read_at: now }).in('id', ids)
  }
  const markAll = () => markRead(items.filter((n) => !n.read_at).map((n) => n.id))
  const clearRead = async () => {
    const ids = items.filter((n) => n.read_at).map((n) => n.id)
    if (!ids.length) return
    setItems((prev) => prev.filter((n) => !n.read_at))
    await supabase.from('notifications').delete().in('id', ids)
  }

  return { items, ready, unread, markRead, markAll, clearRead }
}

export type NotificationsState = ReturnType<typeof useNotifications>

export default function NotificationBell({ state }: { state: NotificationsState }) {
  const navigate = useNavigate()
  const pop = usePopover(360, 520)
  const { items, unread, markRead, markAll, clearRead } = state
  const [perm, setPerm] = useState(() => ('Notification' in window ? Notification.permission : 'denied'))

  const open = (n: AppNotification) => {
    if (!n.read_at) void markRead([n.id])
    pop.setOpen(false)
    if (n.path) navigate('/' + n.path.replace(/^\//, ''))
  }

  const askPermission = async () => {
    if (!('Notification' in window)) return
    setPerm(await Notification.requestPermission())
  }

  return (
    <>
      <button
        ref={pop.anchor}
        className={`icon-btn bell ${pop.open ? 'on' : ''}`}
        aria-label={unread ? `通知（${unread} 則未讀）` : '通知'}
        title="通知"
        onClick={() => pop.setOpen((v) => !v)}
      >
        {unread ? <BellRing size={18} /> : <Bell size={18} />}
        {unread > 0 && <span className="bell-badge">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {pop.open && (
        <div ref={pop.panel} className="popover notif-pop" style={pop.style} role="dialog" aria-label="通知">
          <div className="notif-head">
            <strong>通知</strong>
            <span style={{ flex: 1 }} />
            {unread > 0 && (
              <button className="ghost small" onClick={() => void markAll()}>
                <CheckCheck size={14} /> 全部已讀
              </button>
            )}
          </div>
          <div className="notif-list">
            {items.length === 0 && (
              <div className="empty-state small">
                <Bell size={20} />
                目前沒有通知。被指派待辦、被 @ 標記、有新報名時會出現在這裡。
              </div>
            )}
            {items.map((n) => {
              const k = kinds[n.kind] ?? { icon: Bell, color: 'var(--muted)' }
              const Icon = k.icon
              return (
                <button key={n.id} className={`notif-item ${n.read_at ? '' : 'unread'}`} onClick={() => open(n)}>
                  <span className="notif-icon" style={{ color: k.color, background: `${k.color}1f` }}>
                    <Icon size={15} />
                  </span>
                  <span className="notif-text">
                    <span className="notif-title">{n.title}</span>
                    {n.body && <span className="notif-body">{plainText(n.body)}</span>}
                    <small className="muted">{timeAgo(n.created_at)}</small>
                  </span>
                  {!n.read_at && <span className="notif-dot" aria-label="未讀" />}
                </button>
              )
            })}
          </div>
          <div className="notif-foot">
            {perm === 'default' && (
              <button className="ghost small" onClick={() => void askPermission()}>
                <BellRing size={14} /> 開啟桌面通知
              </button>
            )}
            <span style={{ flex: 1 }} />
            {items.some((n) => n.read_at) && (
              <button className="ghost small" onClick={() => void clearRead()}>
                清除已讀
              </button>
            )}
          </div>
        </div>
      )}
    </>
  )
}
