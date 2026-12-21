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

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('todos')
      .select('*')
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true })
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
            <div key={col.status} className="column">
              <h3>
                {col.label} <span className="muted">{items.length}</span>
              </h3>
              {items.map((t) => (
                <div key={t.id} className={`card ${t.status === 'done' ? 'done' : ''}`}>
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
              ))}
            </div>
          )
        })}
      </div>
    </section>
  )
}
