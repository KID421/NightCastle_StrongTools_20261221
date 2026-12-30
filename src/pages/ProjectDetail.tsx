import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  BookOpen,
  Gamepad2,
  Gift,
  CalendarDays,
  ChartColumn,
  Check,
  LayoutGrid,
  Pencil,
  Armchair,
  MailPlus,
  Plus,
  Presentation,
  Ticket,
  Undo2,
  UtensilsCrossed,
} from 'lucide-react'
import {
  supabase,
  type BudgetLine,
  type CalendarEvent,
  type Project,
  type Todo,
  type Transaction,
} from '../lib/supabase'
import { projectDates, statusOf } from '../lib/projects'
import { nameOf, useMembers } from '../lib/members'
import { regCountNote, useRegCounts } from '../lib/regCount'
import { useFinance } from '../lib/finance'
import { useRealtime } from '../lib/realtime'
import { colorHex } from '../lib/colors'
import { dueState, formatTime, relativeDue, shortDate, twd, ymd } from '../lib/date'
import { removeReceipts } from '../lib/receipts'
import { useUI } from '../lib/ui'
import { useAuth } from '../auth/AuthProvider'
import ProjectDrawer from '../components/ProjectDrawer'
import TxnDrawer from '../components/TxnDrawer'
import RegistrationTab from './project/RegistrationTab'
import InviteTab from './project/InviteTab'
import { AvatarStack } from '../components/MemberPicker'
import RegMeter from '../components/RegMeter'
import EmojiPicker from '../components/EmojiPicker'
import MentionText from '../components/MentionText'
import { projectLeads, todoOwners } from '../lib/todo'
import EventDialog, { draftFromEvent, newDraft, type EventDraft } from '../components/EventDialog'
import EventPlace from '../components/EventPlace'
import ShareButton from '../components/ShareButton'
import { shareEventUrl, shareText } from '../lib/share'

// 編輯器比較大，進到日誌分頁才載入
const PostsTab = lazy(() => import('./project/PostsTab'))
const JamTab = lazy(() => import('./project/JamTab'))
const ReportTab = lazy(() => import('./project/ReportTab'))
const SeatingTab = lazy(() => import('./project/SeatingTab'))
const MealTab = lazy(() => import('./project/MealTab'))
const DrawTab = lazy(() => import('./project/DrawTab'))
const BoardList = lazy(() => import('../components/BoardList'))

const weekdays = ['日', '一', '二', '三', '四', '五', '六']

const scrollToTab = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest', inline: 'nearest' })

export default function ProjectDetail() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { profile } = useAuth()
  const { toast, confirm } = useUI()
  const members = useMembers()
  const fin = useFinance()
  const reg = useRegCounts(id).get(id)
  const isAdmin = profile?.role === 'admin'
  const [params, setParams] = useSearchParams()
  const tabParam = params.get('tab')
  const tab =
    tabParam === 'reg' || tabParam === 'invite' || tabParam === 'posts' || tabParam === 'jam' || tabParam === 'draw' || tabParam === 'seats' || tabParam === 'meals' || tabParam === 'boards' || tabParam === 'report'
      ? tabParam
      : 'overview'

  const [project, setProject] = useState<Project | null>(null)
  const [missing, setMissing] = useState(false)
  const [lines, setLines] = useState<BudgetLine[]>([])
  const [todos, setTodos] = useState<Todo[]>([])
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [editingProject, setEditingProject] = useState(false)
  const [editingTxn, setEditingTxn] = useState<Partial<Transaction> | null>(null)
  const [eventDraft, setEventDraft] = useState<EventDraft | null>(null)
  const [newTodo, setNewTodo] = useState('')
  const [showDone, setShowDone] = useState(false)
  const todoInput = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    const [p, l, t, e] = await Promise.all([
      supabase.from('projects').select('*').eq('id', id).maybeSingle(),
      supabase.from('project_budget_lines').select('*').eq('project_id', id).order('sort'),
      supabase.from('todos').select('*').eq('project_id', id).order('position'),
      supabase.from('calendar_events').select('*').eq('project_id', id).order('starts_at'),
    ])
    if (p.error) toast(p.error.message, 'error')
    setProject((p.data as Project) ?? null)
    setMissing(!p.error && !p.data)
    setLines((l.data as BudgetLine[]) ?? [])
    setTodos((t.data as Todo[]) ?? [])
    setEvents((e.data as CalendarEvent[]) ?? [])
  }, [id, toast])

  useEffect(() => {
    void load()
  }, [load])
  useRealtime('projects', load)
  useRealtime('project_budget_lines', load)
  useRealtime('todos', load)
  useRealtime('calendar_events', load)

  const txns = useMemo(() => fin.txns.filter((t) => t.project_id === id), [fin.txns, id])
  const income = txns.filter((t) => t.kind === 'income').reduce((s, t) => s + t.amount, 0)
  const expense = txns.filter((t) => t.kind === 'expense').reduce((s, t) => s + t.amount, 0)
  const owed = txns.filter((t) => t.paid_by && !t.reimbursement_id).reduce((s, t) => s + t.amount, 0)
  const doneCount = todos.filter((t) => t.status === 'done').length

  // 預算對照：有編列的分類 + 沒編列但有花費的分類
  const budgetRows = useMemo(() => {
    const spent = new Map<string, number>()
    for (const t of txns) if (t.kind === 'expense') spent.set(t.category, (spent.get(t.category) ?? 0) + t.amount)
    const rows = lines.map((l) => ({ category: l.category, budget: l.amount, spent: spent.get(l.category) ?? 0 }))
    for (const [category, v] of spent) {
      if (!lines.some((l) => l.category === category)) rows.push({ category, budget: 0, spent: v })
    }
    return rows
  }, [lines, txns])

  if (missing) {
    return (
      <section className="empty-state">
        <strong>找不到這個活動專案</strong>
        <Link to="/projects" className="link">
          回到活動專案
        </Link>
      </section>
    )
  }
  if (!project) return <div className="skeleton" style={{ height: 240 }} />

  const st = statusOf(project.status)
  const leads = projectLeads(project)
    .map((uid) => members.find((m) => m.id === uid))
    .filter((m) => m !== undefined)
  // 結算報告給管理員與這場活動的負責人
  const canReport = isAdmin || (!!profile && projectLeads(project).includes(profile.id))
  const used = project.budget ? expense / project.budget : 0
  const openTodos = todos.filter((t) => t.status !== 'done')
  const shownTodos = showDone ? todos : openTodos

  const addTodo = async (e: FormEvent) => {
    e.preventDefault()
    const title = newTodo.trim()
    if (!title) return
    const position = todos.length ? Math.min(...todos.map((t) => t.position)) - 1 : 0
    const { error } = await supabase.from('todos').insert({ title, status: 'todo', position, project_id: id })
    if (error) return toast(error.message, 'error')
    setNewTodo('')
    void load()
  }

  const toggleTodo = async (t: Todo) => {
    const status = t.status === 'done' ? 'todo' : 'done'
    setTodos((prev) => prev.map((x) => (x.id === t.id ? { ...x, status } : x)))
    const { error } = await supabase.from('todos').update({ status }).eq('id', t.id)
    if (error) {
      toast(error.message, 'error')
      void load()
    }
  }

  const removeProject = async () => {
    const ok = await confirm({
      title: '刪除這個活動專案？',
      body: `「${project.name}」刪除後，底下的待辦、行程和收支會保留，但不再屬於任何活動。`,
      danger: true,
      okLabel: '刪除',
    })
    if (!ok) return
    const { error } = await supabase.from('projects').delete().eq('id', id)
    if (error) return toast(error.message, 'error')
    toast('已刪除活動專案')
    navigate('/projects')
  }

  const removeTxn = async (r: Partial<Transaction>) => {
    const ok = await confirm({
      title: '刪除這筆紀錄？',
      body: `${r.category} ${twd(r.amount ?? 0)}，刪除後無法復原。`,
      danger: true,
      okLabel: '刪除',
    })
    if (!ok || !r.id) return
    const { error } = await supabase.from('transactions').delete().eq('id', r.id)
    if (error) return toast(error.message, 'error')
    removeReceipts(r.attachments ?? []).catch(() => {})
    setEditingTxn(null)
    toast('已刪除紀錄')
    void fin.reload()
  }

  const newEvent = () => {
    const start = project.starts_on && project.starts_on >= ymd(new Date()) ? project.starts_on : ymd(new Date())
    const end = project.starts_on === start && project.ends_on ? project.ends_on : start
    setEventDraft({ ...newDraft(start, end), color: project.color, projectId: id })
  }

  return (
    <section className="project-page" style={{ ['--pc' as string]: colorHex(project.color) }}>
      <Link to="/projects" className="back-link">
        <ArrowLeft size={15} /> 活動專案
      </Link>

      <div className="project-hero">
        <div className="project-hero-main">
          <div className="row-left">
            <span className="project-pill" style={{ ['--sc' as string]: st.color }}>
              {st.label}
            </span>
          </div>
          <h1>{project.name}</h1>
          <div className="project-meta">
            <span>
              <CalendarDays size={14} /> {projectDates(project)}
            </span>
            <EventPlace location={project.location} url={project.location_url} size={14} />
            {leads.length > 0 && (
              <span>
                <AvatarStack people={leads} size={18} max={4} /> {leads.map((m) => m.display_name).join('、')} 負責
              </span>
            )}
          </div>
          {project.description && <MentionText className="project-desc" text={project.description} members={members} />}
        </div>
        <div className="project-hero-acts">
          {project.reg_enabled && project.reg_slug && (
            <ShareButton title={project.name} text={shareText(project)} url={shareEventUrl(project.reg_slug)} />
          )}
          <button className="ghost" onClick={() => setEditingProject(true)}>
            <Pencil size={15} /> 編輯
          </button>
        </div>
      </div>

      <div className="tabs" role="tablist">
        <button
          role="tab"
          aria-selected={tab === 'overview'}
          className={tab === 'overview' ? 'on' : ''}
          onClick={() => setParams({}, { replace: true })}
        >
          <LayoutGrid size={15} /> 總覽
        </button>
        <button
          role="tab"
          aria-selected={tab === 'reg'}
          className={tab === 'reg' ? 'on' : ''}
          onClick={() => setParams({ tab: 'reg' }, { replace: true })}
        >
          <Ticket size={15} /> 報名與報到
          {project.reg_enabled && <span className="tab-badge live">開放中</span>}
        </button>
        <button
          role="tab"
          aria-selected={tab === 'invite'}
          className={tab === 'invite' ? 'on' : ''}
          onClick={() => setParams({ tab: 'invite' }, { replace: true })}
        >
          <MailPlus size={15} /> 邀請名單
        </button>
        <button
          role="tab"
          aria-selected={tab === 'seats'}
          className={tab === 'seats' ? 'on' : ''}
          onClick={() => setParams({ tab: 'seats' }, { replace: true })}
        >
          <Armchair size={15} /> 座位安排
        </button>
        <button
          role="tab"
          aria-selected={tab === 'meals'}
          className={tab === 'meals' ? 'on' : ''}
          onClick={() => setParams({ tab: 'meals' }, { replace: true })}
        >
          <UtensilsCrossed size={15} /> 點餐
        </button>
        <button
          role="tab"
          aria-selected={tab === 'posts'}
          className={tab === 'posts' ? 'on' : ''}
          onClick={() => setParams({ tab: 'posts' }, { replace: true })}
        >
          <BookOpen size={15} /> 活動日誌
        </button>
        <button
          role="tab"
          aria-selected={tab === 'boards'}
          className={tab === 'boards' ? 'on' : ''}
          onClick={() => setParams({ tab: 'boards' }, { replace: true })}
        >
          <Presentation size={15} /> 白板
        </button>
        <button
          role="tab"
          aria-selected={tab === 'draw'}
          className={tab === 'draw' ? 'on' : ''}
          onClick={() => setParams({ tab: 'draw' }, { replace: true })}
        >
          <Gift size={15} /> 抽獎
        </button>
        {(project.jam_enabled || tab === 'jam') && (
          <button
            role="tab"
            aria-selected={tab === 'jam'}
            className={tab === 'jam' ? 'on' : ''}
            onClick={() => setParams({ tab: 'jam' }, { replace: true })}
          >
            <Gamepad2 size={15} /> Game Jam
          </button>
        )}
        {canReport && (
          <button
            role="tab"
            aria-selected={tab === 'report'}
            // 手機上分頁列會超出畫面，從通知點進來時捲到這個分頁
            ref={tab === 'report' ? scrollToTab : undefined}
            className={tab === 'report' ? 'on' : ''}
            onClick={() => setParams({ tab: 'report' }, { replace: true })}
          >
            <ChartColumn size={15} /> 結算報告
          </button>
        )}
      </div>

      {tab === 'boards' && (
        <Suspense fallback={<div className="skeleton" style={{ height: 260 }} />}>
          <BoardList
            projects={[project]}
            projectId={project.id}
            members={members}
            heading={<p className="muted page-sub">這場活動的討論、流程和場地規劃都可以畫在這裡。</p>}
          />
        </Suspense>
      )}

      {tab === 'seats' && (
        <Suspense fallback={<div className="skeleton" style={{ height: 260 }} />}>
          <SeatingTab project={project} members={members} />
        </Suspense>
      )}

      {tab === 'meals' && (
        <Suspense fallback={<div className="skeleton" style={{ height: 260 }} />}>
          <MealTab project={project} onProjectSaved={load} />
        </Suspense>
      )}

      {tab === 'draw' && (
        <Suspense fallback={<div className="skeleton" style={{ height: 260 }} />}>
          <DrawTab project={project} isAdmin={isAdmin} />
        </Suspense>
      )}

      {tab === 'jam' && (
        <Suspense fallback={<div className="skeleton" style={{ height: 260 }} />}>
          <JamTab project={project} members={members} meId={profile?.id ?? ''} onProjectSaved={load} />
        </Suspense>
      )}

      {tab === 'report' &&
        (canReport ? (
          <Suspense fallback={<div className="skeleton" style={{ height: 260 }} />}>
            <ReportTab project={project} />
          </Suspense>
        ) : (
          <div className="empty-state">結算報告只有管理員和這場活動的負責人能看</div>
        ))}

      {tab === 'posts' && (
        <Suspense fallback={<div className="skeleton" style={{ height: 260 }} />}>
          <PostsTab project={project} members={members} meId={profile?.id} isAdmin={isAdmin} />
        </Suspense>
      )}

      {tab === 'invite' && <InviteTab project={project} members={members} isAdmin={isAdmin} onProjectSaved={load} />}

      {tab === 'reg' && (
        <RegistrationTab
          project={project}
          accounts={fin.accounts}
          txns={txns}
          members={members}
          isAdmin={isAdmin}
          onProjectSaved={load}
          onTxnsChanged={fin.reload}
        />
      )}

      {tab === 'overview' && (
        <>
          <div className="stats">
            {reg && (
              <div className="stat reg-stat">
                <small>報名人數</small>
                <strong>
                  {reg.joined}
                  {reg.capacity ? ` / ${reg.capacity}` : ''} 人
                </strong>
                <RegMeter count={reg} />
                <span className="muted">{regCountNote(reg)}</span>
              </div>
            )}
            <div className="stat">
              <small>預算使用</small>
              <strong className={used > 1 ? 'neg' : ''}>{project.budget ? `${Math.round(used * 100)}%` : '—'}</strong>
              <div className="meter-track">
                <div
                  className={`meter-fill ${used > 1 ? 'over' : used > 0.85 ? 'warn' : ''}`}
                  style={{ width: `${Math.min(used, 1) * 100}%` }}
                />
              </div>
              <span className="muted">
                {project.budget
                  ? `已花 ${twd(expense)}，${used > 1 ? `超支 ${twd(expense - project.budget)}` : `剩 ${twd(project.budget - expense)}`}`
                  : `已花 ${twd(expense)}，尚未設定預算`}
              </span>
            </div>
            <div className="stat">
              <small>收入</small>
              <strong className="pos">{twd(income)}</strong>
              <span className="muted">{txns.filter((t) => t.kind === 'income').length} 筆</span>
            </div>
            <div className="stat">
              <small>淨額</small>
              <strong className={income - expense >= 0 ? 'pos' : 'neg'}>{twd(income - expense)}</strong>
              <span className={owed ? 'warn-text' : 'muted'}>{owed ? `待還代墊 ${twd(owed)}` : '沒有待還代墊'}</span>
            </div>
            <div className="stat">
              <small>待辦進度</small>
              <strong>
                {doneCount}/{todos.length}
              </strong>
              <div className="meter-track">
                <div
                  className="meter-fill done"
                  style={{ width: `${todos.length ? (doneCount / todos.length) * 100 : 0}%` }}
                />
              </div>
              <span className="muted">{openTodos.length ? `還有 ${openTodos.length} 項` : '全部完成'}</span>
            </div>
          </div>

          <div className="project-cols">
            <div className="project-col">
              <div className="panel">
                <div className="panel-head">
                  <h3>預算對照</h3>
                  <button className="ghost small" onClick={() => setEditingProject(true)}>
                    編列預算
                  </button>
                </div>
                {budgetRows.length === 0 && (
                  <div className="empty-state small">還沒有預算或支出。按「編列預算」依分類設定。</div>
                )}
                <div className="budget-rows">
                  {budgetRows.map((r) => {
                    const ratio = r.budget ? r.spent / r.budget : r.spent ? 1 : 0
                    return (
                      <div key={r.category} className="budget-row">
                        <div className="budget-row-head">
                          <span>{r.category}</span>
                          <span className={r.budget && r.spent > r.budget ? 'neg' : 'muted'}>
                            {r.spent.toLocaleString('zh-TW')}
                            {r.budget ? ` / ${r.budget.toLocaleString('zh-TW')}` : '（未編列）'}
                          </span>
                        </div>
                        <div className="meter-track">
                          <div
                            className={`meter-fill ${!r.budget ? 'unbudgeted' : ratio > 1 ? 'over' : ratio > 0.85 ? 'warn' : ''}`}
                            style={{ width: `${Math.min(ratio, 1) * 100}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="panel">
                <div className="panel-head">
                  <h3>收支</h3>
                  <button
                    className="ghost small"
                    onClick={() =>
                      setEditingTxn({ kind: 'expense', occurred_on: ymd(new Date()), project: project.name })
                    }
                  >
                    <Plus size={14} /> 記一筆
                  </button>
                </div>
                {fin.loaded && txns.length === 0 && <div className="empty-state small">這個活動還沒有收支紀錄</div>}
                <ul className="txn-list">
                  {txns.map((r) => (
                    <li key={r.id} className="clickable" onClick={() => setEditingTxn(r)}>
                      <span className="muted txn-date">{shortDate(r.occurred_on)}</span>
                      <span className={`tag ${r.kind}`}>{r.category}</span>
                      <span className="muted ellipsis">{r.note ?? ''}</span>
                      <span style={{ flex: 1 }} />
                      {r.paid_by && (
                        <span className={`tag ${r.reimbursement_id ? 'repaid' : 'owed'}`}>
                          {nameOf(members, r.paid_by)}代墊
                        </span>
                      )}
                      <span className={r.kind === 'income' ? 'pos' : 'neg'}>
                        {r.kind === 'income' ? '+' : '−'}
                        {r.amount.toLocaleString('zh-TW')}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="project-col">
              <div className="panel">
                <div className="panel-head">
                  <h3>待辦</h3>
                  {doneCount > 0 && (
                    <button className="ghost small" onClick={() => setShowDone((v) => !v)}>
                      {showDone ? '隱藏已完成' : `顯示已完成（${doneCount}）`}
                    </button>
                  )}
                </div>
                <form className="quick-add" onSubmit={addTodo}>
                  <Plus size={15} className="muted" />
                  <input
                    ref={todoInput}
                    placeholder="新增這個活動的待辦，按 Enter"
                    value={newTodo}
                    onChange={(e) => setNewTodo(e.target.value)}
                  />
                  <EmojiPicker target={todoInput} value={newTodo} onInsert={setNewTodo} />
                </form>
                <ul className="task-list">
                  {shownTodos.map((t) => {
                    const ds = t.status === 'done' ? null : dueState(t.due_date)
                    const who = todoOwners(t).map((uid) => members.find((m) => m.id === uid))
                    return (
                      <li key={t.id} className={t.status === 'done' ? 'done' : ''}>
                        <button
                          className={`check-btn ${t.status === 'done' ? 'on' : ''}`}
                          aria-label={t.status === 'done' ? '改回未完成' : '標記完成'}
                          onClick={() => toggleTodo(t)}
                        >
                          {t.status === 'done' ? <Undo2 size={11} /> : <Check size={12} />}
                        </button>
                        <span className="task-title">{t.title}</span>
                        {t.status === 'doing' && <span className="chip">進行中</span>}
                        {t.due_date && <span className={`chip due ${ds ?? ''}`}>{relativeDue(t.due_date)}</span>}
                        {who.length > 0 && <AvatarStack people={who} size={20} />}
                      </li>
                    )
                  })}
                </ul>
                {todos.length > 0 && (
                  <Link to="/todos" className="link small-text">
                    到看板調整負責人與截止日
                  </Link>
                )}
              </div>

              <div className="panel">
                <div className="panel-head">
                  <h3>行程</h3>
                  <button className="ghost small" onClick={newEvent}>
                    <Plus size={14} /> 新增行程
                  </button>
                </div>
                {events.length === 0 && <div className="empty-state small">還沒有行程，例如場勘、會議、活動當天</div>}
                <ul className="event-list">
                  {events.map((ev) => {
                    const d = new Date(ev.starts_at)
                    const past = (ev.ends_at ?? ev.starts_at) < new Date().toISOString()
                    return (
                      <li
                        key={ev.id}
                        className={`clickable ${past ? 'past' : ''}`}
                        onClick={() => setEventDraft({ ...draftFromEvent(ev), projectId: id })}
                      >
                        <div className="event-date">
                          <strong>{d.getDate()}</strong>
                          <small>
                            {d.getMonth() + 1}月 週{weekdays[d.getDay()]}
                          </small>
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
            </div>
          </div>
        </>
      )}

      {editingProject && (
        <ProjectDrawer
          project={project}
          lines={lines}
          members={members}
          isAdmin={isAdmin}
          onClose={() => setEditingProject(false)}
          onDelete={removeProject}
          onSaved={(_, msg) => {
            setEditingProject(false)
            toast(msg)
            void load()
          }}
        />
      )}

      {editingTxn && (
        <TxnDrawer
          key={editingTxn.id ?? 'new'}
          txn={editingTxn}
          projects={[project.name]}
          categories={fin.txns}
          accounts={fin.accounts}
          members={members}
          meId={profile?.id}
          repaidOn={fin.reimbursements.find((r) => r.id === editingTxn.reimbursement_id)?.paid_on ?? null}
          readOnly={Boolean(editingTxn.id) && !isAdmin && editingTxn.created_by !== profile?.id}
          creator={editingTxn.created_by ? nameOf(members, editingTxn.created_by) : null}
          onClose={() => setEditingTxn(null)}
          onDelete={() => removeTxn(editingTxn)}
          onSaved={(msg) => {
            setEditingTxn(null)
            toast(msg)
            void fin.reload()
          }}
        />
      )}

      {eventDraft && (
        <EventDialog
          draft={eventDraft}
          onClose={() => setEventDraft(null)}
          onSaved={() => {
            setEventDraft(null)
            void load()
          }}
        />
      )}
    </section>
  )
}
