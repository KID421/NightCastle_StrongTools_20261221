import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CalendarDays, CheckSquare, FolderKanban, MapPin, Plus } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { projectDates, statusOf, useProjects } from '../lib/projects'
import { regCountNote, useRegCounts } from '../lib/regCount'
import { useMembers } from '../lib/members'
import { useRealtime } from '../lib/realtime'
import { colorHex } from '../lib/colors'
import { twd } from '../lib/date'
import { useUI } from '../lib/ui'
import { useAuth } from '../auth/AuthProvider'
import { AvatarStack } from '../components/MemberPicker'
import { projectLeads } from '../lib/todo'
import RegMeter from '../components/RegMeter'
import ProjectDrawer from '../components/ProjectDrawer'

type Filter = 'current' | 'done' | 'all'

interface Stat {
  income: number
  expense: number
  todos: number
  done: number
  events: number
}

export default function Projects() {
  const { profile } = useAuth()
  const { toast } = useUI()
  const navigate = useNavigate()
  const members = useMembers()
  const { projects, loaded } = useProjects()
  const regCounts = useRegCounts()
  const [filter, setFilter] = useState<Filter>('current')
  const [creating, setCreating] = useState(false)
  const [stats, setStats] = useState<Map<string, Stat>>(new Map())

  // 各專案的收支、待辦、行程數量
  const loadStats = useCallback(async () => {
    const [t, d, e] = await Promise.all([
      supabase.from('transactions').select('project_id, kind, amount').not('project_id', 'is', null),
      supabase.from('todos').select('project_id, status').not('project_id', 'is', null),
      supabase.from('calendar_events').select('project_id').not('project_id', 'is', null),
    ])
    const m = new Map<string, Stat>()
    const get = (id: string) => {
      if (!m.has(id)) m.set(id, { income: 0, expense: 0, todos: 0, done: 0, events: 0 })
      return m.get(id)!
    }
    for (const r of (t.data ?? []) as { project_id: string; kind: string; amount: number }[]) {
      if (r.kind === 'income') get(r.project_id).income += r.amount
      else get(r.project_id).expense += r.amount
    }
    for (const r of (d.data ?? []) as { project_id: string; status: string }[]) {
      get(r.project_id).todos++
      if (r.status === 'done') get(r.project_id).done++
    }
    for (const r of (e.data ?? []) as { project_id: string }[]) get(r.project_id).events++
    setStats(m)
  }, [])

  useEffect(() => {
    void loadStats()
  }, [loadStats])
  useRealtime('transactions', loadStats)
  useRealtime('todos', loadStats)

  const visible = useMemo(
    () =>
      projects.filter((p) =>
        filter === 'all'
          ? true
          : filter === 'done'
            ? ['done', 'archived'].includes(p.status)
            : ['planning', 'active'].includes(p.status),
      ),
    [projects, filter],
  )

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>活動專案</h1>
          <p className="muted page-sub">每場活動的待辦、行程、收支與預算都集中在這裡。</p>
        </div>
        <button onClick={() => setCreating(true)}>
          <Plus size={16} /> 新增活動
        </button>
      </div>

      <div className="toolbar">
        <div className="seg">
          {(
            [
              ['current', '籌備與進行中'],
              ['done', '已結束'],
              ['all', '全部'],
            ] as const
          ).map(([k, label]) => (
            <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {!loaded && (
        <div className="project-grid">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton" style={{ height: 190 }} />
          ))}
        </div>
      )}
      {loaded && visible.length === 0 && (
        <div className="empty-state">
          <FolderKanban size={28} />
          <strong>{projects.length ? '這個分類沒有活動' : '還沒有活動專案'}</strong>
          <span>建立一場活動，把待辦、行程和收支都歸到它底下。</span>
          <button className="ghost" onClick={() => setCreating(true)}>
            <Plus size={15} /> 新增活動
          </button>
        </div>
      )}

      <div className="project-grid">
        {visible.map((p) => {
          const s = stats.get(p.id) ?? { income: 0, expense: 0, todos: 0, done: 0, events: 0 }
          const reg = regCounts.get(p.id)
          const st = statusOf(p.status)
          const used = p.budget ? s.expense / p.budget : 0
          const leads = projectLeads(p).map((id) => members.find((m) => m.id === id))
          return (
            <Link
              key={p.id}
              to={`/projects/${p.id}`}
              className="project-tile"
              style={{ ['--pc' as string]: colorHex(p.color) }}
            >
              <div className="project-tile-top">
                <span className="project-pill" style={{ ['--sc' as string]: st.color }}>
                  {st.label}
                </span>
                {leads.length > 0 && <AvatarStack people={leads} size={22} />}
              </div>
              <h3>{p.name}</h3>
              <div className="project-meta muted">
                <span>
                  <CalendarDays size={13} /> {projectDates(p)}
                </span>
                {p.location && (
                  <span>
                    <MapPin size={13} /> {p.location}
                  </span>
                )}
              </div>
              {reg && (
                <div className="budget-meter">
                  <div className="budget-meter-head">
                    <span>
                      報名 <strong>{reg.joined}</strong>
                      {reg.capacity ? ` / ${reg.capacity}` : ''} 人
                    </span>
                    <span className="muted">{regCountNote(reg)}</span>
                  </div>
                  <RegMeter count={reg} />
                </div>
              )}
              <div className="budget-meter">
                <div className="budget-meter-head">
                  <span className="muted">支出 {twd(s.expense)}</span>
                  <span className={used > 1 ? 'neg' : 'muted'}>{p.budget ? `預算 ${twd(p.budget)}` : '未設預算'}</span>
                </div>
                <div className="meter-track">
                  <div
                    className={`meter-fill ${used > 1 ? 'over' : used > 0.85 ? 'warn' : ''}`}
                    style={{ width: `${Math.min(used, 1) * 100}%` }}
                  />
                </div>
              </div>
              <div className="project-foot">
                <span className={s.income - s.expense >= 0 ? 'pos' : 'neg'}>
                  淨額 {s.income - s.expense >= 0 ? '+' : '−'}
                  {Math.abs(s.income - s.expense).toLocaleString('zh-TW')}
                </span>
                <span className="muted">
                  <CheckSquare size={13} /> {s.done}/{s.todos}
                </span>
                <span className="muted">
                  <CalendarDays size={13} /> {s.events}
                </span>
              </div>
            </Link>
          )
        })}
      </div>

      {creating && (
        <ProjectDrawer
          project={{
            status: 'planning',
            color: 'violet',
            lead_id: profile?.id ?? null,
            lead_ids: profile ? [profile.id] : [],
          }}
          lines={[]}
          members={members}
          isAdmin={profile?.role === 'admin'}
          onClose={() => setCreating(false)}
          onSaved={(id, msg) => {
            setCreating(false)
            toast(msg)
            navigate(`/projects/${id}`)
          }}
        />
      )}
    </section>
  )
}
