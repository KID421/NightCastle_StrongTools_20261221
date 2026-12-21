import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, type CalendarEvent } from '../lib/supabase'
import { formatTime, ymd } from '../lib/date'
import { colorHex } from '../lib/colors'
import EventDialog, { draftFromEvent, newDraft, type EventDraft } from '../components/EventDialog'

const weekdays = ['日', '一', '二', '三', '四', '五', '六']
const MAX_LANES = 3

interface Placed {
  ev: CalendarEvent
  startCol: number // 0-6
  endCol: number // 0-6（含）
  lane: number
  continuesBefore: boolean
  continuesAfter: boolean
}

const evStartDay = (ev: CalendarEvent) => ymd(new Date(ev.starts_at))
const evEndDay = (ev: CalendarEvent) => ymd(new Date(ev.ends_at ?? ev.starts_at))

export default function Calendar() {
  const [month, setMonth] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<EventDraft | null>(null)
  const [dayList, setDayList] = useState<string | null>(null)
  // 拖曳選取日期範圍
  const [sel, setSel] = useState<{ a: string; b: string } | null>(null)

  // 月曆：從當月第一天所在週的週日開始，共 6 週
  const weeks = useMemo(() => {
    const first = new Date(month)
    first.setDate(1 - first.getDay())
    return Array.from({ length: 6 }, (_, w) =>
      Array.from({ length: 7 }, (_, i) => {
        const d = new Date(first)
        d.setDate(first.getDate() + w * 7 + i)
        return d
      }),
    )
  }, [month])

  const load = useCallback(async () => {
    const from = weeks[0][0]
    const to = new Date(weeks[5][6])
    to.setDate(to.getDate() + 1)
    const { data, error } = await supabase
      .from('calendar_events')
      .select('*')
      .lt('starts_at', to.toISOString())
      .or(`ends_at.gte.${from.toISOString()},starts_at.gte.${from.toISOString()}`)
      .order('starts_at')
    if (error) setError(error.message)
    else setEvents(data as CalendarEvent[])
  }, [weeks])

  useEffect(() => {
    void load()
  }, [load])

  // 每週排版：跨日活動排成橫條，指派到不重疊的列（lane）
  const layout = useMemo(
    () =>
      weeks.map((days) => {
        const keys = days.map(ymd)
        const wStart = keys[0]
        const wEnd = keys[6]
        const inWeek = events
          .filter((ev) => evStartDay(ev) <= wEnd && evEndDay(ev) >= wStart)
          .sort((a, b) => {
            const la = evEndDay(a) > evStartDay(a) || a.all_day ? 0 : 1
            const lb = evEndDay(b) > evStartDay(b) || b.all_day ? 0 : 1
            if (la !== lb) return la - lb // 跨日／全天排上面
            if (evStartDay(a) !== evStartDay(b)) return evStartDay(a) < evStartDay(b) ? -1 : 1
            if (evEndDay(a) !== evEndDay(b)) return evEndDay(a) > evEndDay(b) ? -1 : 1
            return a.starts_at < b.starts_at ? -1 : 1
          })
        const lanes: boolean[][] = []
        const placed: Placed[] = []
        const hidden = Array(7).fill(0) as number[]
        for (const ev of inWeek) {
          const s = evStartDay(ev)
          const e = evEndDay(ev)
          const startCol = s < wStart ? 0 : keys.indexOf(s)
          const endCol = e > wEnd ? 6 : keys.indexOf(e)
          let lane = 0
          while (lanes[lane]?.slice(startCol, endCol + 1).some(Boolean)) lane++
          if (lane >= MAX_LANES) {
            for (let c = startCol; c <= endCol; c++) hidden[c]++
            continue
          }
          lanes[lane] ??= Array(7).fill(false)
          for (let c = startCol; c <= endCol; c++) lanes[lane][c] = true
          placed.push({ ev, startCol, endCol, lane, continuesBefore: s < wStart, continuesAfter: e > wEnd })
        }
        return { days, keys, placed, hidden }
      }),
    [weeks, events],
  )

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

  const inSel = (key: string) => {
    if (!sel) return false
    const [a, b] = sel.a <= sel.b ? [sel.a, sel.b] : [sel.b, sel.a]
    return key >= a && key <= b
  }

  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1))
  const goToday = () => {
    const d = new Date()
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1))
  }
  const today = ymd(new Date())
  const saved = () => {
    setDraft(null)
    setDayList(null)
    void load()
  }

  const dayEvents = dayList ? events.filter((ev) => evStartDay(ev) <= dayList && evEndDay(ev) >= dayList) : []

  return (
    <section>
      <div className="page-head">
        <div className="row">
          <h1>行事曆</h1>
          <button onClick={() => setDraft(newDraft(today))}>＋ 新增活動</button>
        </div>
        <div className="row">
          <button className="ghost small" onClick={goToday}>
            今天
          </button>
          <button className="ghost small" onClick={() => shift(-1)} aria-label="上個月">
            ‹
          </button>
          <button className="ghost small" onClick={() => shift(1)} aria-label="下個月">
            ›
          </button>
          <strong className="month-label">
            {month.getFullYear()} 年 {month.getMonth() + 1} 月
          </strong>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      <p className="muted hint">點日期新增活動，按住拖曳可一次選多天；點活動可編輯。</p>

      <div className="month">
        <div className="month-head">
          {weekdays.map((w) => (
            <div key={w}>{w}</div>
          ))}
        </div>
        {layout.map(({ days, keys, placed, hidden }) => (
          <div key={keys[0]} className="week">
            <div className="week-bg">
              {days.map((d, i) => {
                const key = keys[i]
                const cls = ['day', d.getMonth() !== month.getMonth() && 'other', inSel(key) && 'selecting']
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
            <div className="week-events">
              {placed.map((p) => {
                const multi = p.ev.all_day || evEndDay(p.ev) > evStartDay(p.ev)
                const hex = colorHex(p.ev.color)
                return (
                  <button
                    key={p.ev.id}
                    className={`bar ${multi ? 'solid' : 'timed'} ${p.continuesBefore ? 'cont-l' : ''} ${p.continuesAfter ? 'cont-r' : ''}`}
                    style={{
                      gridColumn: `${p.startCol + 1} / ${p.endCol + 2}`,
                      gridRow: p.lane + 1,
                      ...(multi ? { background: hex } : { ['--dot' as string]: hex }),
                    }}
                    title={p.ev.title}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => setDraft(draftFromEvent(p.ev))}
                  >
                    {!multi && <span className="dot" />}
                    {!multi && <span className="bar-time">{formatTime(p.ev.starts_at)}</span>}
                    <span className="bar-title">{p.ev.title}</span>
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>

      {dayList && (
        <div className="modal-backdrop" onMouseDown={() => setDayList(null)}>
          <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
            <h3>{dayList.replace(/-/g, '/')}</h3>
            {dayEvents.map((ev) => (
              <button
                key={ev.id}
                className="list-item"
                onClick={() => {
                  setDayList(null)
                  setDraft(draftFromEvent(ev))
                }}
              >
                <span className="dot" style={{ background: colorHex(ev.color) }} />
                <span className="muted">{ev.all_day ? '全天' : formatTime(ev.starts_at)}</span>
                {ev.title}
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
                ＋ 新增
              </button>
            </div>
          </div>
        </div>
      )}

      {draft && (
        <EventDialog key={draft.id ?? 'new'} draft={draft} onClose={() => setDraft(null)} onSaved={saved} />
      )}
    </section>
  )
}
