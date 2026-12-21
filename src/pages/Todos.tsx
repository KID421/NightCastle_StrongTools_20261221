import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase, type Todo, type TodoStatus } from '../lib/supabase'
import { nameOf, useMembers } from '../lib/members'
import { ymd } from '../lib/date'
import { useAuth } from '../auth/AuthProvider'

const columns: { status: TodoStatus; label: string }[] = [
  { status: 'todo', label: '待處理' },
  { status: 'doing', label: '進行中' },
  { status: 'done', label: '已完成' },
]

export default function Todos() {
  const { profile } = useAuth()
  const members = useMembers()
  const [todos, setTodos] = useState<Todo[]>([])
  const [error, setError] = useState<string | null>(null)
  const [onlyMine, setOnlyMine] = useState(false)
  const [title, setTitle] = useState('')
  const [assignee, setAssignee] = useState('')
  const [due, setDue] = useState('')
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropAt, setDropAt] = useState<{ status: TodoStatus; index: number } | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('todos').select('*').order('position', { ascending: true })
    if (error) setError(error.message)
    else setTodos(data as Todo[])
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const add = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    const { error } = await supabase.from('todos').insert({
      title: title.trim(),
      assignee_id: assignee || null,
      due_date: due || null,
      position: Math.min(0, ...todos.filter((t) => t.status === 'todo').map((t) => t.position)) - 1,
    })
    if (error) return setError(error.message)
    setTitle('')
    setDue('')
    void load()
  }

  const update = async (id: string, patch: Partial<Todo>) => {
    const { error } = await supabase.from('todos').update(patch).eq('id', id)
    if (error) setError(error.message)
    else void load()
  }

  const remove = async (id: string) => {
    if (!confirm('確定刪除這項待辦？')) return
    const { error } = await supabase.from('todos').delete().eq('id', id)
    if (error) setError(error.message)
    else void load()
  }

  // 拖放：算出放到目標欄第 index 個位置時的 position（取前後兩張卡片的中間值）
  const drop = async (status: TodoStatus, index: number) => {
    const id = dragId
    setDragId(null)
    setDropAt(null)
    if (!id) return
    const col = todos.filter((t) => t.status === status && t.id !== id)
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
    // 先在畫面上更新，再寫入資料庫
    setTodos((prev) =>
      prev.map((t) => (t.id === id ? { ...t, status, position } : t)).sort((a, b) => a.position - b.position),
    )
    const { error } = await supabase.from('todos').update({ status, position }).eq('id', id)
    if (error) {
      setError(error.message)
      void load()
    }
  }

  const today = ymd(new Date())
  const visible = onlyMine ? todos.filter((t) => t.assignee_id === profile?.id) : todos

  return (
    <section>
      <div className="page-head">
        <h1>待辦</h1>
        <label className="check">
          <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
          只看指派給我的
        </label>
      </div>
      {error && <p className="error">{error}</p>}

      <form className="inline-form" onSubmit={add}>
        <input placeholder="新增待辦…" value={title} onChange={(e) => setTitle(e.target.value)} />
        <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          <option value="">未指派</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.display_name}
            </option>
          ))}
        </select>
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        <button type="submit">新增</button>
      </form>

      <div className="board">
        {columns.map((col) => {
          const items = visible.filter((t) => t.status === col.status)
          return (
            <div
              key={col.status}
              className={`column ${dropAt?.status === col.status ? 'drop-target' : ''}`}
              onDragOver={(e) => {
                if (!dragId) return
                e.preventDefault()
                // 依滑鼠位置決定插入點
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
                if (dropAt?.status !== col.status || dropAt.index !== index)
                  setDropAt({ status: col.status, index })
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropAt(null)
              }}
              onDrop={(e) => {
                e.preventDefault()
                void drop(col.status, dropAt?.status === col.status ? dropAt.index : items.length)
              }}
            >
              <h3>
                {col.label} <span className="muted">{items.length}</span>
              </h3>
              {items.map((t, _i, arr) => {
                const others = arr.filter((x) => x.id !== dragId)
                const idx = others.indexOf(t)
                return (
                  <div key={t.id} className="card-slot">
                    {dropAt?.status === col.status && idx !== -1 && dropAt.index === idx && (
                      <div className="drop-line" />
                    )}
                    <div
                      data-card={t.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'move'
                        e.dataTransfer.setData('text/plain', t.id)
                        setDragId(t.id)
                      }}
                      onDragEnd={() => {
                        setDragId(null)
                        setDropAt(null)
                      }}
                      className={`card draggable ${t.status === 'done' ? 'done' : ''} ${dragId === t.id ? 'dragging' : ''}`}
                    >
                      <div className="card-title">{t.title}</div>
                      <div className="card-meta">
                        <select
                          value={t.assignee_id ?? ''}
                          onChange={(e) => update(t.id, { assignee_id: e.target.value || null })}
                        >
                          <option value="">未指派</option>
                          {members.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.display_name}
                            </option>
                          ))}
                        </select>
                        {t.due_date && (
                          <span className={t.status !== 'done' && t.due_date < today ? 'error' : 'muted'}>
                            {t.due_date.slice(5).replace('-', '/')} 截止
                          </span>
                        )}
                      </div>
                      <div className="card-actions">
                        <select
                          value={t.status}
                          onChange={(e) => update(t.id, { status: e.target.value as TodoStatus })}
                        >
                          {columns.map((c) => (
                            <option key={c.status} value={c.status}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        <button className="ghost small" onClick={() => remove(t.id)}>
                          刪除
                        </button>
                      </div>
                      <small className="muted">由 {nameOf(members, t.created_by)} 建立</small>
                    </div>
                  </div>
                )
              })}
              {dropAt?.status === col.status &&
                dropAt.index === items.filter((x) => x.id !== dragId).length && <div className="drop-line" />}
              {items.length === 0 && <p className="muted empty-col">把卡片拖到這裡</p>}
            </div>
          )
        })}
      </div>
    </section>
  )
}
