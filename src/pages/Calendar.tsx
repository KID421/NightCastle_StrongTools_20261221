import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { supabase, type CalendarEvent } from '../lib/supabase'
import { formatTime, ymd } from '../lib/date'

const weekdays = ['日', '一', '二', '三', '四', '五', '六']

export default function Calendar() {
  const [month, setMonth] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const [selected, setSelected] = useState(() => ymd(new Date()))
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [error, setError] = useState<string | null>(null)

  const [title, setTitle] = useState('')
  const [allDay, setAllDay] = useState(false)
  const [start, setStart] = useState('19:00')
  const [end, setEnd] = useState('21:00')
  const [location, setLocation] = useState('')

  // 月曆格子：從當月第一天所在週的週日開始，共 6 週
  const days = useMemo(() => {
    const first = new Date(month)
    first.setDate(1 - first.getDay())
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(first)
      d.setDate(first.getDate() + i)
      return d
    })
  }, [month])

  const load = useCallback(async () => {
    const from = days[0]
    const to = new Date(days[41])
    to.setDate(to.getDate() + 1)
    const { data, error } = await supabase
      .from('calendar_events')
      .select('*')
      .gte('starts_at', from.toISOString())
      .lt('starts_at', to.toISOString())
      .order('starts_at')
    if (error) setError(error.message)
    else setEvents(data as CalendarEvent[])
  }, [days])

  useEffect(() => {
    void load()
  }, [load])

  const byDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>()
    for (const ev of events) {
      const key = ymd(new Date(ev.starts_at))
      map.set(key, [...(map.get(key) ?? []), ev])
    }
    return map
  }, [events])

  const add = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    const startsAt = new Date(`${selected}T${allDay ? '00:00' : start}`)
    const endsAt = allDay || !end ? null : new Date(`${selected}T${end}`)
    const { error } = await supabase.from('calendar_events').insert({
      title: title.trim(),
      location: location.trim() || null,
      all_day: allDay,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt?.toISOString() ?? null,
    })
    if (error) return setError(error.message)
    setTitle('')
    setLocation('')
    void load()
  }

  const remove = async (id: string) => {
    if (!confirm('確定刪除這個行程？')) return
    const { error } = await supabase.from('calendar_events').delete().eq('id', id)
    if (error) setError(error.message)
    else void load()
  }

  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1))
  const today = ymd(new Date())
  const dayEvents = byDay.get(selected) ?? []

  return (
    <section>
      <div className="page-head">
        <h1>行事曆</h1>
        <div className="row">
          <button className="ghost small" onClick={() => shift(-1)}>‹</button>
          <strong>
            {month.getFullYear()} 年 {month.getMonth() + 1} 月
          </strong>
          <button className="ghost small" onClick={() => shift(1)}>›</button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}

      <div className="cal-layout">
        <div className="cal-grid">
          {weekdays.map((w) => (
            <div key={w} className="cal-head">{w}</div>
          ))}
          {days.map((d) => {
            const key = ymd(d)
            const list = byDay.get(key) ?? []
            const cls = [
              'cal-cell',
              d.getMonth() !== month.getMonth() && 'other',
              key === today && 'today',
              key === selected && 'selected',
            ]
              .filter(Boolean)
              .join(' ')
            return (
              <button key={key} className={cls} onClick={() => setSelected(key)}>
                <span className="cal-num">{d.getDate()}</span>
                {list.slice(0, 3).map((ev) => (
                  <span key={ev.id} className="cal-pill">{ev.title}</span>
                ))}
                {list.length > 3 && <span className="muted">+{list.length - 3}</span>}
              </button>
            )
          })}
        </div>

        <aside className="cal-side">
          <h3>{selected.replace(/-/g, '/')}</h3>
          {dayEvents.length === 0 && <p className="muted">這天沒有行程</p>}
          {dayEvents.map((ev) => (
            <div key={ev.id} className="card">
              <div className="card-title">{ev.title}</div>
              <div className="muted">
                {ev.all_day
                  ? '全天'
                  : `${formatTime(ev.starts_at)}${ev.ends_at ? ` – ${formatTime(ev.ends_at)}` : ''}`}
                {ev.location && ` · ${ev.location}`}
              </div>
              <button className="ghost small" onClick={() => remove(ev.id)}>刪除</button>
            </div>
          ))}

          <form className="stack-form" onSubmit={add}>
            <input placeholder="新增行程…" value={title} onChange={(e) => setTitle(e.target.value)} />
            <label className="check">
              <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
              全天
            </label>
            {!allDay && (
              <div className="row">
                <input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
                <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
              </div>
            )}
            <input placeholder="地點（選填）" value={location} onChange={(e) => setLocation(e.target.value)} />
            <button type="submit">加入 {selected.slice(5).replace('-', '/')}</button>
          </form>
        </aside>
      </div>
    </section>
  )
}
