import { useSearchParams } from 'react-router-dom'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { AlignLeft, Calendar as CalIcon, Flag, FolderKanban, Plus, Search, Trash2 } from 'lucide-react'
import { supabase, type Todo, type TodoStatus } from '../lib/supabase'
import { nameOf, useMembers } from '../lib/members'
import { dueState, relativeDue } from '../lib/date'
import { priorities, statuses, todoOwners } from '../lib/todo'
import { useRealtime } from '../lib/realtime'
import { useUI } from '../lib/ui'
import { useAuth } from '../auth/AuthProvider'
import Avatar from '../components/Avatar'
import TodoInvites from '../components/TodoInvites'
import MemberPicker, { AvatarStack } from '../components/MemberPicker'
import MentionTextarea from '../components/MentionTextarea'
import EmojiPicker from '../components/EmojiPicker'
import Drawer from '../components/Drawer'
import { useProjects } from '../lib/projects'
import type { Project } from '../lib/supabase'

export default function Todos() {
  const { profile } = useAuth()
  const { toast, confirm } = useUI()
  const members = useMembers()
  const { projects } = useProjects()
  const [todos, setTodos] = useState<Todo[]>([])
  const [loaded, setLoaded] = useState(false)
  const [query, setQuery] = useState('')
  const [who, setWho] = useState<string>('all') // all | me | <id> | none
  const [minPriority, setMinPriority] = useState(0)
  const [adding, setAdding] = useState<TodoStatus | null>(null)
  const [newTitle, setNewTitle] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropAt, setDropAt] = useState<{ status: TodoStatus; index: number } | null>(null)
  const addInput = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('todos').select('*').order('position', { ascending: true })
    if (error) toast(error.message, 'error')
    else setTodos(data as Todo[])
    setLoaded(true)
  }, [toast])

  useEffect(() => {
    void load()
  }, [load])
  useRealtime('todos', load)

  // 從通知或搜尋進來：?open=待辦ID 直接打開、?who=成員ID 篩選負責人
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    const open = params.get('open')
    const w = params.get('who')
    if (!open && !w) return
    if (open) setOpenId(open)
    if (w) setWho(w)
    setParams({}, { replace: true })
  }, [params, setParams])

  // 鍵盤快捷鍵：N 新增
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || openId) return
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault()
        setAdding('todo')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openId])

  useEffect(() => {
    if (adding) addInput.current?.focus()
  }, [adding])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return todos.filter((t) => {
      if (q && !`${t.title} ${t.description ?? ''}`.toLowerCase().includes(q)) return false
      const owners = todoOwners(t)
      if (who === 'me' && !owners.includes(profile?.id ?? '')) return false
      if (who === 'none' && owners.length) return false
      if (!['all', 'me', 'none'].includes(who) && !owners.includes(who)) return false
      if (t.priority < minPriority) return false
      return true
    })
  }, [todos, query, who, minPriority, profile])

  const add = async (e: FormEvent, status: TodoStatus) => {
    e.preventDefault()
    const title = newTitle.trim()
    if (!title) return setAdding(null)
    const colPositions = todos.filter((t) => t.status === status).map((t) => t.position)
    const position = colPositions.length ? Math.min(...colPositions) - 1 : 0
    const assignee_id = (who !== 'all' && who !== 'none' ? (who === 'me' ? profile?.id : who) : null) ?? null
    const { data, error } = await supabase
      .from('todos')
      .insert({ title, status, position, assignee_id, assignee_ids: assignee_id ? [assignee_id] : [] })
      .select()
      .single()
    if (error) return toast(error.message, 'error')
    setTodos((prev) => [data as Todo, ...prev].sort((a, b) => a.position - b.position))
    setNewTitle('')
  }

  const patch = async (id: string, change: Partial<Todo>) => {
    const before = todos
    setTodos((prev) => prev.map((t) => (t.id === id ? { ...t, ...change } : t)).sort((a, b) => a.position - b.position))
    const { error } = await supabase.from('todos').update(change).eq('id', id)
    if (error) {
      setTodos(before)
      toast(error.message, 'error')
    }
  }

  const remove = async (t: Todo) => {
    const ok = await confirm({
      title: '刪除這項待辦？',
      body: `「${t.title}」刪除後無法復原。`,
      danger: true,
      okLabel: '刪除',
    })
    if (!ok) return
    setOpenId(null)
    setTodos((prev) => prev.filter((x) => x.id !== t.id))
    const { error } = await supabase.from('todos').delete().eq('id', t.id)
    if (error) {
      toast(error.message, 'error')
      void load()
    } else toast('已刪除待辦')
  }

  const drop = async (status: TodoStatus, index: number) => {
    const id = dragId
    setDragId(null)
    setDropAt(null)
    if (!id) return
    const moving = todos.find((t) => t.id === id)
    const col = visible.filter((t) => t.status === status && t.id !== id)
    const before = col[index - 1]?.position
    const after = col[index]?.position
    const position =
      before === undefined && after === undefined
        ? 0
        : before === undefined
          ? after! - 1
          : after === undefined
            ? before + 1
            : (before + after) / 2
    if (moving?.status === status && moving.position === position) return
    await patch(id, { status, position })
    if (moving && moving.status !== status && status === 'done') toast(`完成「${moving.title}」🎉`)
  }

  const open = todos.find((t) => t.id === openId) ?? null
  const counts = {
    all: todos.length,
    me: todos.filter((t) => todoOwners(t).includes(profile?.id ?? '') && t.status !== 'done').length,
  }

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1>待辦</h1>
          <p className="muted sub">拖曳卡片換狀態或排序，點卡片看詳細。按 N 快速新增。</p>
        </div>
        <button onClick={() => setAdding('todo')}>
          <Plus size={16} /> 新增待辦
        </button>
      </div>

      <div className="toolbar">
        <label className="search">
          <Search size={15} />
          <input placeholder="搜尋待辦…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div className="seg">
          <button className={who === 'all' ? 'on' : ''} onClick={() => setWho('all')}>
            全部 <span className="count">{counts.all}</span>
          </button>
          <button className={who === 'me' ? 'on' : ''} onClick={() => setWho('me')}>
            我的 <span className="count">{counts.me}</span>
          </button>
          <button className={who === 'none' ? 'on' : ''} onClick={() => setWho('none')}>
            未指派
          </button>
        </div>
        <div className="avatar-filter">
          {members.map((m) => (
            <button
              key={m.id}
              className={`avatar-btn ${who === m.id ? 'on' : ''}`}
              title={m.display_name ?? ''}
              onClick={() => setWho(who === m.id ? 'all' : m.id)}
            >
              <Avatar profile={m} size={26} />
            </button>
          ))}
        </div>
        <select value={minPriority} onChange={(e) => setMinPriority(Number(e.target.value))}>
          <option value={0}>所有優先度</option>
          <option value={2}>中以上</option>
          <option value={3}>只看高</option>
        </select>
      </div>

      <div className="board">
        {statuses.map((col) => {
          const items = visible.filter((t) => t.status === col.status)
          const others = items.filter((x) => x.id !== dragId)
          return (
            <div
              key={col.status}
              className={`column ${dropAt?.status === col.status ? 'drop-target' : ''}`}
              onDragOver={(e) => {
                if (!dragId) return
                e.preventDefault()
                const cards = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-card]')].filter(
                  (el) => el.dataset.card !== dragId,
                )
                let index = cards.length
                for (let i = 0; i < cards.length; i++) {
                  const r = cards[i].getBoundingClientRect()
                  if (e.clientY < r.top + r.height / 2) {
                    index = i
                    break
                  }
                }
                if (dropAt?.status !== col.status || dropAt.index !== index) setDropAt({ status: col.status, index })
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropAt(null)
              }}
              onDrop={(e) => {
                e.preventDefault()
                void drop(col.status, dropAt?.status === col.status ? dropAt.index : others.length)
              }}
            >
              <div className="column-head">
                <span className="status-dot" style={{ background: col.color }} />
                <span className="column-title">{col.label}</span>
                <span className="count">{items.length}</span>
                <span style={{ flex: 1 }} />
                <button className="icon-btn" aria-label={`在${col.label}新增`} onClick={() => setAdding(col.status)}>
                  <Plus size={16} />
                </button>
              </div>

              {adding === col.status && (
                <form className="quick-add with-emoji" onSubmit={(e) => add(e, col.status)}>
                  <input
                    ref={addInput}
                    placeholder="輸入標題後按 Enter，Esc 取消"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setAdding(null)
                        setNewTitle('')
                      }
                    }}
                    onBlur={() => !newTitle.trim() && setAdding(null)}
                  />
                  <EmojiPicker target={addInput} value={newTitle} onInsert={setNewTitle} />
                </form>
              )}

              <div className="column-body">
                {!loaded &&
                  Array.from({ length: 2 }, (_, i) => <div key={i} className="card skeleton" style={{ height: 76 }} />)}
                {items.map((t) => {
                  const idx = others.indexOf(t)
                  const owners = todoOwners(t).map((id) => members.find((m) => m.id === id))
                  const ds = t.status === 'done' ? null : dueState(t.due_date)
                  const pr = priorities[t.priority] ?? priorities[0]
                  return (
                    <div key={t.id}>
                      {dropAt?.status === col.status && idx !== -1 && dropAt.index === idx && (
                        <div className="drop-line" />
                      )}
                      <div
                        data-card={t.id}
                        draggable
                        tabIndex={0}
                        onClick={() => setOpenId(t.id)}
                        onKeyDown={(e) => e.key === 'Enter' && setOpenId(t.id)}
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = 'move'
                          e.dataTransfer.setData('text/plain', t.id)
                          setDragId(t.id)
                        }}
                        onDragEnd={() => {
                          setDragId(null)
                          setDropAt(null)
                        }}
                        className={`card todo-card ${t.status === 'done' ? 'done' : ''} ${dragId === t.id ? 'dragging' : ''}`}
                        style={{ ['--pr' as string]: pr.color }}
                      >
                        <div className="card-title">{t.title}</div>
                        <div className="card-foot">
                          {t.priority > 0 && (
                            <span className="chip" title={`優先度：${pr.label}`}>
                              <Flag size={12} color={pr.color} fill={pr.color} /> {pr.label}
                            </span>
                          )}
                          {t.due_date && (
                            <span className={`chip due ${ds ?? ''}`}>
                              <CalIcon size={12} /> {relativeDue(t.due_date)}
                            </span>
                          )}
                          {t.project_id && (
                            <span className="chip">
                              <FolderKanban size={12} /> {projects.find((p) => p.id === t.project_id)?.name ?? '活動'}
                            </span>
                          )}
                          {t.description && <AlignLeft size={13} className="muted" aria-label="有說明" />}
                          <span style={{ flex: 1 }} />
                          <AvatarStack people={owners} size={22} />
                        </div>
                      </div>
                    </div>
                  )
                })}
                {dropAt?.status === col.status && dropAt.index === others.length && <div className="drop-line" />}
                {loaded && items.length === 0 && adding !== col.status && (
                  <div className="empty-col">{dragId ? '放到這裡' : '沒有項目'}</div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {open && (
        <TodoDrawer
          key={open.id}
          todo={open}
          creator={nameOf(members, open.created_by)}
          members={members}
          projects={projects}
          onClose={() => setOpenId(null)}
          onPatch={(c) => patch(open.id, c)}
          onDelete={() => remove(open)}
        />
      )}
    </section>
  )
}

function TodoDrawer({
  todo,
  creator,
  members,
  projects,
  onClose,
  onPatch,
  onDelete,
}: {
  todo: Todo
  creator: string
  members: ReturnType<typeof useMembers>
  projects: Project[]
  onClose: () => void
  onPatch: (c: Partial<Todo>) => void
  onDelete: () => void
}) {
  const [title, setTitle] = useState(todo.title)
  const [desc, setDesc] = useState(todo.description ?? '')
  const titleRef = useRef<HTMLTextAreaElement>(null)

  return (
    <Drawer
      title={
        <span className="muted">
          由 {creator} 建立 · {new Date(todo.created_at).toLocaleDateString('zh-TW')}
        </span>
      }
      onClose={onClose}
      footer={
        <button className="ghost danger" onClick={onDelete}>
          <Trash2 size={15} /> 刪除
        </button>
      }
    >
      <div className="with-emoji">
        <textarea
          ref={titleRef}
          className="title-input"
          rows={1}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => title.trim() && title !== todo.title && onPatch({ title: title.trim() })}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), (e.target as HTMLElement).blur())}
        />
        <EmojiPicker
          size={18}
          target={titleRef}
          value={title}
          onInsert={(v) => {
            setTitle(v)
            if (v.trim()) onPatch({ title: v.trim() })
          }}
        />
      </div>

      <div className="props">
        <span className="prop-label">狀態</span>
        <div className="seg">
          {statuses.map((s) => (
            <button
              key={s.status}
              className={todo.status === s.status ? 'on' : ''}
              onClick={() => onPatch({ status: s.status })}
            >
              <span className="status-dot" style={{ background: s.color }} /> {s.label}
            </button>
          ))}
        </div>

        <span className="prop-label">優先度</span>
        <div className="seg">
          {priorities.map((p) => (
            <button
              key={p.value}
              className={todo.priority === p.value ? 'on' : ''}
              onClick={() => onPatch({ priority: p.value })}
            >
              <Flag size={12} color={p.color} fill={p.value ? p.color : 'none'} /> {p.label}
            </button>
          ))}
        </div>

        <span className="prop-label">負責人</span>
        <MemberPicker
          members={members}
          value={todoOwners(todo)}
          onChange={(ids) => onPatch({ assignee_ids: ids, assignee_id: ids[0] ?? null })}
        />

        <span className="prop-label">活動專案</span>
        <select value={todo.project_id ?? ''} onChange={(e) => onPatch({ project_id: e.target.value || null })}>
          <option value="">不屬於任何活動</option>
          {projects
            .filter((p) => p.status !== 'archived' || p.id === todo.project_id)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
        </select>

        <span className="prop-label">截止日</span>
        <div className="row-left">
          <input
            type="date"
            value={todo.due_date ?? ''}
            onChange={(e) => onPatch({ due_date: e.target.value || null })}
          />
          {todo.due_date && (
            <button className="ghost small" onClick={() => onPatch({ due_date: null })}>
              清除
            </button>
          )}
        </div>
      </div>

      <span className="prop-label">說明</span>
      <MentionTextarea
        value={desc}
        members={members}
        rows={6}
        placeholder="補充細節、連結、檢查清單…（@ 標記夥伴、# 加標籤）"
        onChange={setDesc}
        onBlur={(v) => v !== (todo.description ?? '') && onPatch({ description: v.trim() || null })}
      />
      <TodoInvites todoId={todo.id} projects={projects} members={members} />
    </Drawer>
  )
}
