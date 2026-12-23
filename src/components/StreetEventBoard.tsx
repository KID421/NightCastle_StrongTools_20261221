import { useEffect, useState, type ReactNode } from 'react'
import { PartyPopper } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formatDateTime, formatTime, ymd } from '../lib/date'
import type { Costume } from '../lib/streetEvent'

interface BoardEvent {
  id: string
  name: string
  costume: Costume
  /** 巨大香腸要翻幾下，0＝這場沒有 */
  goal: number
  total: number
  starts_at: string
  ends_at: string
  live: boolean
  change_ms: number
}

const REFRESH = 60_000
const looks: Record<Costume, string | null> = {
  none: null,
  party: '全街戴上派對帽',
  santa: '全街戴上聖誕帽',
  sausage: '整條街變成香腸人',
}

function period(e: BoardEvent) {
  const sameDay = ymd(new Date(e.starts_at)) === ymd(new Date(e.ends_at))
  if (e.live) return `到 ${ymd(new Date()) === ymd(new Date(e.ends_at)) ? formatTime(e.ends_at) : formatDateTime(e.ends_at)}`
  return `${formatDateTime(e.starts_at)} – ${sameDay ? formatTime(e.ends_at) : formatDateTime(e.ends_at)}`
}

/** 首頁的夜城街道限時活動（0045）。沒有活動、或尚未執行 SQL 時整塊不顯示。children 是進入街道的按鈕 */
export default function StreetEventBoard({
  children,
  className = '',
  title = '夜城街道活動',
}: {
  children: ReactNode
  className?: string
  title?: ReactNode
}) {
  const [list, setList] = useState<BoardEvent[]>([])

  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const load = async () => {
      let next = REFRESH
      if (!document.hidden) {
        const { data, error } = await supabase.rpc('street_event_board')
        if (!alive || error?.code === 'PGRST202') return
        if (!error) {
          const events = data as BoardEvent[]
          setList(events)
          // 活動開始或結束的那一刻就更新
          next = Math.min(REFRESH, ...events.map((e) => e.change_ms + 500))
        }
      }
      timer = setTimeout(() => void load(), next)
    }
    void load()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [])

  if (!list.length) return null

  return (
    <section className={`street-events ${className}`} aria-label="夜城街道活動">
      <PartyPopper size={34} aria-hidden />
      <div>
        <h2>{title}</h2>
        <ul>
          {list.map((e) => {
            const what = [looks[e.costume], e.goal > 0 && '合力烤巨大香腸'].filter(Boolean).join('、')
            return (
              <li key={e.id}>
                <span className={`chip ${e.live ? 'live' : ''}`}>{e.live ? '進行中' : '即將開始'}</span>
                <strong>{e.name}</strong>
                <span className="muted">
                  {period(e)}
                  {what && `・${what}`}
                </span>
                {e.live && e.goal > 0 && (
                  <span className="street-events-roast">
                    <progress value={e.total} max={e.goal} aria-label="巨大香腸進度" />
                    {e.total >= e.goal ? '烤好了！' : `已翻 ${e.total.toLocaleString('zh-TW')} / ${e.goal.toLocaleString('zh-TW')} 下`}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      </div>
      {children}
    </section>
  )
}
