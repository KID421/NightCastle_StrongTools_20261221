import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CheckSquare, ChevronLeft, ChevronRight, MapPin, MessageCircle, Plus } from 'lucide-react'
import { supabase, type CalendarEvent, type DiscordEvent, type Todo } from '../lib/supabase'
import { addDays, formatTime, ymd } from '../lib/date'
import { colorHex } from '../lib/colors'
import { useRealtime } from '../lib/realtime'
import { useUI } from '../lib/ui'
import DiscordEventDialog from '../components/DiscordEventDialog'
import EventDialog, { draftFromEvent, newDraft, type EventDraft } from '../components/EventDialog'

type View = 'month' | 'week' | 'list'
const weekdays = ['日', '一', '二', '三', '四', '五', '六']
const MAX_LANES = 3
const MOBILE_LANES = 2

/** 手機寬度時月曆每週少顯示一排，避免「還有 N 個」蓋住活動 */
function useNarrow(query = '(max-width: 640px)') {
  const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setNarrow(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return narrow
}
const HOUR_PX = 48

/** 月曆／週曆上的一個項目：活動或待辦截止日 */
interface Item {
  id: string
  title: string
  start: string // YYYY-MM-DD
  end: string
  spanning: boolean // 跨日或全天，畫成實心橫條
  color: string
  time?: string
  ev?: CalendarEvent
  todo?: Todo
  dc?: DiscordEvent
}

interface Placed extends Item {
  startCol: number
  endCol: number
  lane: number
  contL: boolean
  contR: boolean
}

/** Discord 活動套用行程的格式，月、週、列表檢視就能共用 */
const fromDiscord = (e: DiscordEvent): CalendarEvent => ({
  id: `dc-${e.id}`,
  title: e.name,
  description: e.description,
  location: e.location,
  starts_at: e.starts_at,
  ends_at: e.ends_at,
  all_day: false,
  color: '',
  project_id: null,
  created_by: '',
})

const evStart = (ev: CalendarEvent) => ymd(new Date(ev.starts_at))
const evEnd = (ev: CalendarEvent) => ymd(new Date(ev.ends_at ?? ev.starts_at))
const isSpanning = (ev: CalendarEvent) => ev.all_day || evEnd(ev) > evStart(ev)
const startOfWeek = (d: Date) => addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -d.getDay())

function layoutWeek(keys: string[], items: Item[], maxLanes: number) {
  const wStart = keys[0]
  const wEnd = keys[6]
  const inWeek = items
    .filter((it) => it.start <= wEnd && it.end >= wStart)
    .sort((a, b) => {
      if (a.spanning !== b.spanning) return a.spanning ? -1 : 1
      if (a.start !== b.start) return a.start < b.start ? -1 : 1
      if (a.end !== b.end) return a.end > b.end ? -1 : 1
      return (a.time ?? '') < (b.time ?? '') ? -1 : 1
    })
  const lanes: boolean[][] = []
  const placed: Placed[] = []
  const hidden = Array(7).fill(0) as number[]
  for (const it of inWeek) {
    const startCol = it.start < wStart ? 0 : keys.indexOf(it.start)
    const endCol = it.end > wEnd ? 6 : keys.indexOf(it.end)
    let lane = 0
    while (lanes[lane]?.slice(startCol, endCol + 1).some(Boolean)) lane++
    if (lane >= maxLanes) {
      for (let c = startCol; c <= endCol; c++) hidden[c]++
      continue
    }
    lanes[lane] ??= Array(7).fill(false)
    for (let c = startCol; c <= endCol; c++) lanes[lane][c] = true
    placed.push({ ...it, startCol, endCol, lane, contL: it.start < wStart, contR: it.end > wEnd })
  }
  return { placed, hidden, laneCount: lanes.length }
}

export default function Calendar() {
  const navigate = useNavigate()
  const { toast } = useUI()
  const [view, setView] = useState<View>(() => (localStorage.getItem('cal-view') as View) || 'month')
  const narrow = useNarrow()
  const [cursor, setCursor] = useState(() => new Date())
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [todos, setTodos] = useState<Todo[]>([])
  const [dcEvents, setDcEvents] = useState<DiscordEvent[]>([])
  const [dcOpen, setDcOpen] = useState<DiscordEvent | null>(null)
  const [showDiscord, setShowDiscord] = useState(() => localStorage.getItem('cal-discord') !== '0')
  const [showTodos, setShowTodos] = useState(() => localStorage.getItem('cal-todos') !== '0')
  const [draft, setDraft] = useState<EventDraft | null>(null)
  const [dayList, setDayList] = useState<string | null>(null)
  const [sel, setSel] = useState<{ a: string; b: string } | null>(null)
  const scroller = useRef<HTMLDivElement>(null)

  // 從通知或搜尋進來：?open=行程ID 跳到那天並打開
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    const open = params.get('open')
    if (!open) return
    setParams({}, { replace: true })
    void supabase
      .from('calendar_events')
      .select('*')
      .eq('id', open)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return toast('找不到這個行程', 'error')
        const ev = data as CalendarEvent
        setCursor(new Date(ev.starts_at))
        setDraft(draftFromEvent(ev))
      })
  }, [params, setParams, toast])

  useEffect(() => localStorage.setItem('cal-view', view), [view])
  useEffect(() => localStorage.setItem('cal-todos', showTodos ? '1' : '0'), [showTodos])
  useEffect(() => localStorage.setItem('cal-discord', showDiscord ? '1' : '0'), [showDiscord])

  // 目前檢視的日期範圍
  const range = useMemo(() => {
    if (view === 'week') {
      const s = startOfWeek(cursor)
      return { from: s, days: Array.from({ length: 7 }, (_, i) => addDays(s, i)) }
    }
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
    const s = startOfWeek(first)
    return { from: s, days: Array.from({ length: 42 }, (_, i) => addDays(s, i)) }
  }, [view, cursor])

  const load = useCallback(async () => {
    const from = range.days[0]
    const to = addDays(range.days[range.days.length - 1], 1)
    const [evRes, todoRes, dcRes] = await Promise.all([
      supabase
        .from('calendar_events')
        .select('*')
        .lt('starts_at', to.toISOString())
        .or(`ends_at.gte.${from.toISOString()},starts_at.gte.${from.toISOString()}`)
        .order('starts_at'),
      supabase.from('todos').select('*').gte('due_date', ymd(from)).lt('due_date', ymd(to)).neq('status', 'done'),
      supabase
        .from('discord_events')
        .select('*')
        .lt('starts_at', to.toISOString())
        .or(`ends_at.gte.${from.toISOString()},starts_at.gte.${from.toISOString()}`)
        .order('starts_at'),
    ])
    if (evRes.error) toast(evRes.error.message, 'error')
    else setEvents(evRes.data as CalendarEvent[])
    if (!todoRes.error) setTodos(todoRes.data as Todo[])
    // 還沒執行 0035 時沒有這張表，直接略過
    if (!dcRes.error) setDcEvents(dcRes.data as DiscordEvent[])
  }, [range, toast])

  useEffect(() => {
    void load()
  }, [load])
  useRealtime('calendar_events', load)

  // 週檢視：捲到早上 8 點
  useEffect(() => {
    if (view === 'week' && scroller.current) scroller.current.scrollTop = HOUR_PX * 8 - 8
  }, [view])

  const items = useMemo<Item[]>(() => {
    const evItems: Item[] = events.map((ev) => ({
      id: ev.id,
      title: ev.title,
      start: evStart(ev),
      end: evEnd(ev),
      spanning: isSpanning(ev),
      color: colorHex(ev.color),
      time: ev.all_day ? undefined : formatTime(ev.starts_at),
      ev,
    }))
    const todoItems: Item[] = showTodos
      ? todos.map((t) => ({
          id: `todo-${t.id}`,
          title: t.title,
          start: t.due_date!,
          end: t.due_date!,
          spanning: false,
          color: '#8d8fa8',
          todo: t,
        }))
      : []
    const dcItems: Item[] = showDiscord
      ? dcEvents.map((e) => {
          const ev = fromDiscord(e)
          return {
            id: ev.id,
            title: ev.title,
            start: evStart(ev),
            end: evEnd(ev),
            spanning: isSpanning(ev),
            color: '#5865f2',
            time: formatTime(ev.starts_at),
            ev,
            dc: e,
          }
        })
      : []
    return [...evItems, ...dcItems, ...todoItems]
  }, [events, todos, showTodos, dcEvents, showDiscord])

  // 拖曳選取多天（月檢視）
  useEffect(() => {
    if (!sel) return
    const up = () => {
      const [a, b] = sel.a <= sel.b ? [sel.a, sel.b] : [sel.b, sel.a]
      setSel(null)
      setDraft(newDraft(a, b))
    }
    window.addEventListener('mouseup', up)
    return () => window.removeEventListener('mouseup', up)
  }, [sel])

  // 鍵盤：T 今天、←→ 切換、M/W/L 檢視
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || draft || dayList || dcOpen) return
      if (e.key === 't' || e.key === 'T') setCursor(new Date())
      else if (e.key === 'ArrowLeft') shift(-1)
      else if (e.key === 'ArrowRight') shift(1)
      else if (e.key === 'm' || e.key === 'M') setView('month')
      else if (e.key === 'w' || e.key === 'W') setView('week')
      else if (e.key === 'l' || e.key === 'L') setView('list')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const inSel = (key: string) => {
    if (!sel) return false
    const [a, b] = sel.a <= sel.b ? [sel.a, sel.b] : [sel.b, sel.a]
    return key >= a && key <= b
  }

  function shift(n: number) {
    if (view === 'week') setCursor((c) => addDays(c, 7 * n))
    else setCursor((c) => new Date(c.getFullYear(), c.getMonth() + n, 1))
  }

  const openItem = (it: Item) => {
    if (it.dc) setDcOpen(it.dc)
    else if (it.ev) setDraft(draftFromEvent(it.ev))
    else navigate('/todos')
  }

  const today = ymd(new Date())
  const saved = () => {
    setDraft(null)
    setDayList(null)
    void load()
  }

  const title =
    view === 'week'
      ? (() => {
          const s = range.days[0]
          const e = range.days[6]
          return s.getMonth() === e.getMonth()
            ? `${s.getFullYear()} 年 ${s.getMonth() + 1} 月`
            : `${s.getFullYear()} 年 ${s.getMonth() + 1} – ${e.getMonth() + 1} 月`
        })()
      : `${cursor.getFullYear()} 年 ${cursor.getMonth() + 1} 月`

  const renderBar = (p: Placed, compact = false) => (
    <button
      key={p.id}
      className={`bar ${p.spanning ? 'solid' : 'timed'} ${p.todo ? 'todo' : ''} ${p.contL ? 'cont-l' : ''} ${p.contR ? 'cont-r' : ''}`}
      style={{
        gridColumn: `${p.startCol + 1} / ${p.endCol + 2}`,
        gridRow: p.lane + 1,
        ...(p.spanning ? { background: p.color } : { ['--dot' as string]: p.color }),
      }}
      title={p.title}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={() => openItem(p)}
    >
      {p.dc && <MessageCircle size={12} aria-label="Discord 活動" />}
      {p.todo ? <CheckSquare size={12} className="muted" /> : !p.dc && !p.spanning && <span className="dot" />}
      {!p.spanning && p.time && !compact && <span className="bar-time">{p.time}</span>}
      <span className="bar-title">{p.title}</span>
    </button>
  )

  return (
    <section className="page">
      <div className="page-head">
        <div className="row-left">
          <h1>行事曆</h1>
        </div>
        <button onClick={() => setDraft(newDraft(today))}>
          <Plus size={16} /> 新增活動
        </button>
      </div>

      <div className="toolbar">
        <button className="ghost small" onClick={() => setCursor(new Date())}>
          今天
        </button>
        <div className="row-left">
          <button className="icon-btn" aria-label="上一頁" onClick={() => shift(-1)}>
            <ChevronLeft size={18} />
          </button>
          <button className="icon-btn" aria-label="下一頁" onClick={() => shift(1)}>
            <ChevronRight size={18} />
          </button>
        </div>
        <strong className="cal-title">{title}</strong>
        <span style={{ flex: 1 }} />
        <label className="check">
          <input type="checkbox" checked={showTodos} onChange={(e) => setShowTodos(e.target.checked)} />
          顯示待辦截止日
        </label>
        {(dcEvents.length > 0 || !showDiscord) && (
          <label className="check">
            <input type="checkbox" checked={showDiscord} onChange={(e) => setShowDiscord(e.target.checked)} />
            顯示 Discord 活動
          </label>
        )}
        <div className="seg">
          {(
            [
              ['month', '月'],
              ['week', '週'],
              ['list', '列表'],
            ] as const
          ).map(([v, label]) => (
            <button key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {view === 'month' && (
        <div className="month">
          <div className="month-head">
            {weekdays.map((w) => (
              <div key={w}>{w}</div>
            ))}
          </div>
          {Array.from({ length: 6 }, (_, w) => {
            const days = range.days.slice(w * 7, w * 7 + 7)
            const keys = days.map(ymd)
            const { placed, hidden } = layoutWeek(keys, items, narrow ? MOBILE_LANES : MAX_LANES)
            return (
              <div key={keys[0]} className="week">
                <div className="week-bg">
                  {days.map((d, i) => {
                    const key = keys[i]
                    const cls = ['day', d.getMonth() !== cursor.getMonth() && 'other', inSel(key) && 'selecting']
                      .filter(Boolean)
                      .join(' ')
                    return (
                      <div
                        key={key}
                        className={cls}
                        onMouseDown={(e) => {
                          if (e.button !== 0) return
                          e.preventDefault()
                          setSel({ a: key, b: key })
                        }}
                        onMouseEnter={() => sel && setSel({ ...sel, b: key })}
                      >
                        <span className={`day-num ${key === today ? 'today' : ''}`}>{d.getDate()}</span>
                        {hidden[i] > 0 && (
                          <button
                            className="more"
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={() => setDayList(key)}
                          >
                            還有 {hidden[i]} 個
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
                <div className="week-events">{placed.map((p) => renderBar(p))}</div>
              </div>
            )
          })}
        </div>
      )}

      {view === 'week' && (
        <WeekView
          days={range.days}
          items={items}
          today={today}
          scroller={scroller}
          renderBar={renderBar}
          onOpen={openItem}
          onCreate={(date, start, end) => setDraft(newDraft(date, date, start, end))}
        />
      )}

      {view === 'list' && <ListView days={range.days} cursor={cursor} items={items} today={today} onOpen={openItem} />}

      <p className="muted hint">快捷鍵：T 今天、← → 切換、M／W／L 切換月／週／列表。月檢視可按住拖曳選多天。</p>

      {dayList && (
        <div className="modal-backdrop" onMouseDown={() => setDayList(null)}>
          <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
            <h3>{dayList.replace(/-/g, '/')}</h3>
            {items
              .filter((it) => it.start <= dayList && it.end >= dayList)
              .map((it) => (
                <button
                  key={it.id}
                  className="list-item"
                  onClick={() => {
                    setDayList(null)
                    openItem(it)
                  }}
                >
                  <span className="dot" style={{ background: it.color }} />
                  <span className="muted">{it.todo ? '待辦' : (it.time ?? '全天')}</span>
                  {it.title}
                </button>
              ))}
            <div className="modal-actions">
              <span style={{ flex: 1 }} />
              <button
                onClick={() => {
                  setDraft(newDraft(dayList))
                  setDayList(null)
                }}
              >
                <Plus size={15} /> 新增
              </button>
            </div>
          </div>
        </div>
      )}

      {dcOpen && (
        <DiscordEventDialog
          event={dcOpen}
          onClose={() => setDcOpen(null)}
          onChanged={(e) => {
            setDcOpen(e)
            void load()
          }}
        />
      )}
      {draft && <EventDialog key={draft.id ?? 'new'} draft={draft} onClose={() => setDraft(null)} onSaved={saved} />}
    </section>
  )
}

function WeekView({
  days,
  items,
  today,
  scroller,
  renderBar,
  onOpen,
  onCreate,
}: {
  days: Date[]
  items: Item[]
  today: string
  scroller: React.RefObject<HTMLDivElement | null>
  renderBar: (p: Placed, compact?: boolean) => React.ReactNode
  onOpen: (it: Item) => void
  onCreate: (date: string, start: string, end: string) => void
}) {
  const keys = days.map(ymd)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])

  // 全天列：跨日／全天活動與待辦
  const top = layoutWeek(
    keys,
    items.filter((it) => it.spanning || it.todo),
    4,
  )
  // 時間格：單日、有時間的活動
  const timed = items.filter((it) => !it.spanning && !it.todo && it.ev)

  const hm = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`

  return (
    <div className="weekview">
      <div className="wv-head">
        <div className="wv-gutter" />
        {days.map((d, i) => (
          <div key={keys[i]} className={`wv-day-head ${keys[i] === today ? 'today' : ''}`}>
            <small>週{weekdays[d.getDay()]}</small>
            <span className="wv-date">{d.getDate()}</span>
          </div>
        ))}
      </div>
      <div className="wv-allday">
        <div className="wv-gutter muted">全天</div>
        <div className="wv-allday-grid" style={{ gridTemplateRows: `repeat(${Math.max(1, top.laneCount)}, 22px)` }}>
          {top.placed.map((p) => renderBar(p, true))}
        </div>
      </div>
      <div className="wv-scroll" ref={scroller}>
        <div className="wv-grid" style={{ height: HOUR_PX * 24 }}>
          <div className="wv-gutter wv-hours">
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} style={{ top: h * HOUR_PX }}>
                {h === 0 ? '' : `${h}:00`}
              </span>
            ))}
          </div>
          {days.map((d, i) => {
            const key = keys[i]
            const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
            const dayEnd = dayStart + 86400000
            // 當天的活動，計算位置並處理重疊
            const evs = timed
              .map((it) => {
                const s = Math.max(new Date(it.ev!.starts_at).getTime(), dayStart)
                const e = Math.min(it.ev!.ends_at ? new Date(it.ev!.ends_at).getTime() : s + 3600000, dayEnd)
                return { it, s, e: Math.max(e, s + 15 * 60000) }
              })
              .filter((x) => x.s < dayEnd && x.e > dayStart && x.s >= dayStart)
              .sort((a, b) => a.s - b.s || b.e - a.e)
            const cols: number[] = []
            const placed = evs.map((x) => {
              let c = cols.findIndex((end) => end <= x.s)
              if (c === -1) {
                c = cols.length
                cols.push(x.e)
              } else cols[c] = x.e
              return { ...x, col: c }
            })
            const nCols = Math.max(1, cols.length)
            const nowMin = (now.getTime() - dayStart) / 60000
            return (
              <div
                key={key}
                className={`wv-col ${key === today ? 'today' : ''}`}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect()
                  const min = Math.floor(((e.clientY - r.top) / HOUR_PX) * 2) * 30
                  onCreate(key, hm(min), hm(Math.min(min + 60, 23 * 60 + 59)))
                }}
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <div key={h} className="wv-hour" style={{ top: h * HOUR_PX }} />
                ))}
                {placed.map(({ it, s, e, col }) => (
                  <button
                    key={it.id}
                    className="wv-event"
                    style={{
                      top: ((s - dayStart) / 3600000) * HOUR_PX,
                      height: Math.max(((e - s) / 3600000) * HOUR_PX - 2, 18),
                      left: `calc(${(col / nCols) * 100}% + 2px)`,
                      width: `calc(${100 / nCols}% - 4px)`,
                      ['--c' as string]: it.color,
                    }}
                    onClick={(ev) => {
                      ev.stopPropagation()
                      onOpen(it)
                    }}
                  >
                    <strong>{it.title}</strong>
                    <span>
                      {formatTime(new Date(s).toISOString())} – {formatTime(new Date(e).toISOString())}
                    </span>
                    {it.ev?.location && (
                      <span>
                        <MapPin size={10} /> {it.ev.location}
                      </span>
                    )}
                  </button>
                ))}
                {key === today && <div className="wv-now" style={{ top: (nowMin / 60) * HOUR_PX }} />}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function ListView({
  days,
  cursor,
  items,
  today,
  onOpen,
}: {
  days: Date[]
  cursor: Date
  items: Item[]
  today: string
  onOpen: (it: Item) => void
}) {
  const inMonth = days.filter((d) => d.getMonth() === cursor.getMonth()).map(ymd)
  const groups = inMonth
    .map((key) => ({
      key,
      // 跨日活動只在開始那天（或本月第一天）列出一次，避免每天重複
      list: items
        .filter((it) => (it.start === key || (it.start < inMonth[0] && key === inMonth[0])) && it.end >= key)
        .sort((a, b) => (a.spanning !== b.spanning ? (a.spanning ? -1 : 1) : (a.time ?? '') < (b.time ?? '') ? -1 : 1)),
    }))
    .filter((g) => g.list.length)

  if (!groups.length) return <div className="empty-state">這個月還沒有活動</div>

  return (
    <div className="agenda">
      {groups.map(({ key, list }) => {
        const d = new Date(`${key}T00:00`)
        return (
          <div key={key} className={`agenda-day ${key === today ? 'today' : ''} ${key < today ? 'past' : ''}`}>
            <div className="agenda-date">
              <span className="agenda-num">{d.getDate()}</span>
              <small>
                {d.getMonth() + 1} 月 · 週{weekdays[d.getDay()]}
              </small>
            </div>
            <div className="agenda-items">
              {list.map((it) => (
                <button key={it.id} className="agenda-item" onClick={() => onOpen(it)}>
                  <span className="dot" style={{ background: it.color }} />
                  <span className="agenda-time muted">
                    {it.todo
                      ? '待辦截止'
                      : it.spanning
                        ? it.start === it.end
                          ? '全天'
                          : `${it.start.slice(5).replace('-', '/')} – ${it.end.slice(5).replace('-', '/')}`
                        : it.time}
                  </span>
                  <span className="agenda-title">{it.title}</span>
                  {it.ev?.location && (
                    <span className="muted agenda-loc">
                      <MapPin size={12} /> {it.ev.location}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}
