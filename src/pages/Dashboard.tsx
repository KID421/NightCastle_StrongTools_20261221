import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, ArrowRight, CalendarDays, Check, CheckSquare, Flag, Landmark, Play, Wallet } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { supabase, type CalendarEvent, type Todo, type Transaction } from '../lib/supabase'
import { addDays, dueState, formatTime, relativeDue, twd, ymd } from '../lib/date'
import { colorHex } from '../lib/colors'
import { priorities } from '../lib/todo'
import { useRealtime } from '../lib/realtime'
import { useUI } from '../lib/ui'
import { accountBalances, outstandingByMember, useFinance } from '../lib/finance'
import NewsStrip from '../components/posts/NewsStrip'
import StreetEventBoard from '../components/StreetEventBoard'
import { plainText } from '../lib/markdown'

const weekdays = ['日', '一', '二', '三', '四', '五', '六']

function greeting() {
  const h = new Date().getHours()
  if (h < 5) return '夜深了'
  if (h < 11) return '早安'
  if (h < 14) return '午安'
  if (h < 18) return '下午好'
  return '晚安'
}

export default function Dashboard() {
  const { profile } = useAuth()
  const { toast } = useUI()
  const [myTodos, setMyTodos] = useState<Todo[]>([])
  const [upcoming, setUpcoming] = useState<CalendarEvent[]>([])
  const [monthTxns, setMonthTxns] = useState<Transaction[]>([])
  const [loaded, setLoaded] = useState(false)
  const fin = useFinance()

  const load = useCallback(async () => {
    if (!profile) return
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    const end = addDays(start, 14)
    const monthStart = ymd(new Date()).slice(0, 7) + '-01'
    const [t, e, x] = await Promise.all([
      supabase
        .from('todos')
        .select('*')
        .contains('assignee_ids', [profile.id])
        .neq('status', 'done')
        .order('due_date', { ascending: true, nullsFirst: false })
        .order('priority', { ascending: false }),
      supabase
        .from('calendar_events')
        .select('*')
        .lt('starts_at', end.toISOString())
        .or(`ends_at.gte.${start.toISOString()},starts_at.gte.${start.toISOString()}`)
        .order('starts_at')
        .limit(10),
      supabase
        .from('transactions')
        .select('*')
        .gte('occurred_on', monthStart)
        .order('occurred_on', { ascending: false }),
    ])
    setMyTodos((t.data as Todo[]) ?? [])
    setUpcoming(((e.data as CalendarEvent[]) ?? []).sort((a, b) => (a.starts_at < b.starts_at ? -1 : 1)))
    setMonthTxns((x.data as Transaction[]) ?? [])
    setLoaded(true)
  }, [profile])

  useEffect(() => {
    void load()
  }, [load])
  useRealtime('todos', load)

  const complete = async (t: Todo) => {
    setMyTodos((prev) => prev.filter((x) => x.id !== t.id))
    const { error } = await supabase.from('todos').update({ status: 'done' }).eq('id', t.id)
    if (error) {
      toast(error.message, 'error')
      void load()
    } else
      toast(`完成「${t.title}」🎉`, 'success', {
        label: '復原',
        run: async () => {
          await supabase.from('todos').update({ status: t.status }).eq('id', t.id)
          void load()
        },
      })
  }

  const overdue = myTodos.filter((t) => dueState(t.due_date) === 'overdue').length
  const weekEnd = ymd(addDays(new Date(), 7))
  const thisWeek = upcoming.filter((e) => ymd(new Date(e.starts_at)) <= weekEnd).length
  const inc = monthTxns.filter((r) => r.kind === 'income').reduce((s, r) => s + r.amount, 0)
  const exp = monthTxns.filter((r) => r.kind === 'expense').reduce((s, r) => s + r.amount, 0)
  const now = new Date()
  const totalAssets = [...accountBalances(fin).values()].reduce((a, b) => a + b, 0)
  const myOwed = profile ? (outstandingByMember(fin.txns).get(profile.id) ?? []).reduce((a, t) => a + t.amount, 0) : 0

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1>
            {greeting()}，{profile?.display_name ?? '夥伴'}
          </h1>
          <p className="muted sub">
            {now.getMonth() + 1} 月 {now.getDate()} 日 · 週{weekdays[now.getDay()]}
          </p>
        </div>
      </div>

      <StreetEventBoard>
        <Link to="/street" className="site-btn small">
          <Play size={14} /> 前往街道
        </Link>
      </StreetEventBoard>

      <NewsStrip />

      <div className="kpis">
        <Link to="/todos" className="kpi">
          <span className="kpi-icon">
            <CheckSquare size={18} />
          </span>
          <small>我的待辦</small>
          <strong>{loaded ? myTodos.length : '–'}</strong>
        </Link>
        <Link to="/todos" className={`kpi ${overdue ? 'warn' : ''}`}>
          <span className="kpi-icon">
            <AlertCircle size={18} />
          </span>
          <small>已逾期</small>
          <strong>{loaded ? overdue : '–'}</strong>
        </Link>
        <Link to="/calendar" className="kpi">
          <span className="kpi-icon">
            <CalendarDays size={18} />
          </span>
          <small>未來 7 天活動</small>
          <strong>{loaded ? thisWeek : '–'}</strong>
        </Link>
        <Link to="/ledger?tab=accounts" className="kpi">
          <span className="kpi-icon">
            <Landmark size={18} />
          </span>
          <small>夜城總資產{myOwed > 0 && ` · 欠你 ${twd(myOwed)}`}</small>
          <strong>{fin.loaded ? twd(totalAssets) : '–'}</strong>
        </Link>
        <Link to="/ledger" className="kpi">
          <span className="kpi-icon">
            <Wallet size={18} />
          </span>
          <small>本月結餘</small>
          <strong className={inc - exp >= 0 ? 'pos' : 'neg'}>{loaded ? twd(inc - exp) : '–'}</strong>
        </Link>
      </div>

      <div className="dash">
        <div className="panel">
          <div className="panel-head">
            <h3>我的待辦</h3>
            <Link to="/todos" className="link">
              全部 <ArrowRight size={14} />
            </Link>
          </div>
          {loaded && myTodos.length === 0 && <div className="empty-state small">沒有指派給你的待辦 🎉</div>}
          <ul className="task-list">
            {myTodos.slice(0, 8).map((t) => {
              const ds = dueState(t.due_date)
              return (
                <li key={t.id}>
                  <button className="check-btn" aria-label="標記完成" onClick={() => complete(t)}>
                    <Check size={12} />
                  </button>
                  <span className="task-title">{t.title}</span>
                  {t.priority >= 2 && (
                    <Flag size={12} color={priorities[t.priority].color} fill={priorities[t.priority].color} />
                  )}
                  {t.due_date && <span className={`chip due ${ds ?? ''}`}>{relativeDue(t.due_date)}</span>}
                </li>
              )
            })}
          </ul>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h3>近期行程</h3>
            <Link to="/calendar" className="link">
              行事曆 <ArrowRight size={14} />
            </Link>
          </div>
          {loaded && upcoming.length === 0 && <div className="empty-state small">兩週內沒有行程</div>}
          <ul className="event-list">
            {upcoming.map((ev) => {
              const d = new Date(ev.starts_at)
              return (
                <li key={ev.id}>
                  <div className="event-date">
                    <strong>{d.getDate()}</strong>
                    <small>週{weekdays[d.getDay()]}</small>
                  </div>
                  <span className="event-bar" style={{ background: colorHex(ev.color) }} />
                  <div>
                    <div>{ev.title}</div>
                    <small className="muted">
                      {ev.all_day ? '全天' : formatTime(ev.starts_at)}
                      {ev.location && ` · ${ev.location}`}
                    </small>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h3>本月最近收支</h3>
            <Link to="/ledger" className="link">
              記帳 <ArrowRight size={14} />
            </Link>
          </div>
          {loaded && monthTxns.length === 0 && <div className="empty-state small">本月還沒有紀錄</div>}
          <ul className="txn-list">
            {monthTxns.slice(0, 6).map((r) => (
              <li key={r.id}>
                <span className={`tag ${r.kind}`}>{r.category}</span>
                <span className="muted ellipsis">{r.project ?? plainText(r.note)}</span>
                <span style={{ flex: 1 }} />
                <span className={r.kind === 'income' ? 'pos' : 'neg'}>
                  {r.kind === 'income' ? '+' : '−'}
                  {r.amount.toLocaleString('zh-TW')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
