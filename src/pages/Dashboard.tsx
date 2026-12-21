import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { supabase, type CalendarEvent, type Todo } from '../lib/supabase'
import { formatDateTime, ymd } from '../lib/date'

export default function Dashboard() {
  const { profile } = useAuth()
  const [myTodos, setMyTodos] = useState<Todo[]>([])
  const [upcoming, setUpcoming] = useState<CalendarEvent[]>([])

  useEffect(() => {
    if (!profile) return
    supabase
      .from('todos')
      .select('*')
      .eq('assignee_id', profile.id)
      .neq('status', 'done')
      .order('due_date', { ascending: true, nullsFirst: false })
      .limit(8)
      .then(({ data }) => setMyTodos((data as Todo[]) ?? []))

    const start = new Date()
    start.setHours(0, 0, 0, 0)
    const end = new Date(start)
    end.setDate(end.getDate() + 14)
    supabase
      .from('calendar_events')
      .select('*')
      .gte('starts_at', start.toISOString())
      .lt('starts_at', end.toISOString())
      .order('starts_at')
      .limit(8)
      .then(({ data }) => setUpcoming((data as CalendarEvent[]) ?? []))
  }, [profile])

  const today = ymd(new Date())

  return (
    <section>
      <h1>歡迎回來，{profile?.display_name ?? '夥伴'}</h1>
      <div className="dash">
        <div className="panel">
          <h3>我的待辦</h3>
          {myTodos.length === 0 && <p className="muted">沒有指派給你的待辦 🎉</p>}
          <ul>
            {myTodos.map((t) => (
              <li key={t.id}>
                {t.title}
                {t.due_date && (
                  <span className={t.due_date < today ? 'error' : 'muted'}>
                    {' '}· {t.due_date.slice(5).replace('-', '/')}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <Link to="/todos">看全部待辦 →</Link>
        </div>
        <div className="panel">
          <h3>未來兩週行程</h3>
          {upcoming.length === 0 && <p className="muted">近期沒有行程</p>}
          <ul>
            {upcoming.map((ev) => (
              <li key={ev.id}>
                <span className="muted">{formatDateTime(ev.starts_at, ev.all_day)}</span> {ev.title}
              </li>
            ))}
          </ul>
          <Link to="/calendar">打開行事曆 →</Link>
        </div>
      </div>
    </section>
  )
}
