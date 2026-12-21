import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { supabase, type Transaction } from '../lib/supabase'
import { nameOf, useMembers } from '../lib/members'
import { twd, ymd } from '../lib/date'
import { useAuth } from '../auth/AuthProvider'

const defaultCategories = ['場地', '餐飲', '交通', '住宿', '器材', '獎品', '行銷', '報名費', '贊助', '其他']

export default function Ledger() {
  const { profile } = useAuth()
  const members = useMembers()
  const [rows, setRows] = useState<Transaction[]>([])
  const [error, setError] = useState<string | null>(null)
  const [projectFilter, setProjectFilter] = useState('')

  const [kind, setKind] = useState<'income' | 'expense'>('expense')
  const [date, setDate] = useState(() => ymd(new Date()))
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('')
  const [project, setProject] = useState('')
  const [note, setNote] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('transactions')
      .select('*')
      .order('occurred_on', { ascending: false })
      .order('created_at', { ascending: false })
    if (error) setError(error.message)
    else setRows(data as Transaction[])
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const projects = useMemo(
    () => [...new Set(rows.map((r) => r.project).filter((p): p is string => Boolean(p)))].sort(),
    [rows],
  )
  const categories = useMemo(
    () => [...new Set([...defaultCategories, ...rows.map((r) => r.category)])],
    [rows],
  )

  const visible = projectFilter
    ? rows.filter((r) => (projectFilter === '__none' ? !r.project : r.project === projectFilter))
    : rows
  const income = visible.filter((r) => r.kind === 'income').reduce((s, r) => s + r.amount, 0)
  const expense = visible.filter((r) => r.kind === 'expense').reduce((s, r) => s + r.amount, 0)

  const add = async (e: FormEvent) => {
    e.preventDefault()
    const n = Math.round(Number(amount))
    if (!n || n <= 0 || !category.trim()) return setError('請填寫金額與類別')
    const { error } = await supabase.from('transactions').insert({
      kind,
      occurred_on: date,
      amount: n,
      category: category.trim(),
      project: project.trim() || null,
      note: note.trim() || null,
    })
    if (error) return setError(error.message)
    setError(null)
    setAmount('')
    setNote('')
    void load()
  }

  const remove = async (id: string) => {
    if (!confirm('確定刪除這筆紀錄？')) return
    const { error } = await supabase.from('transactions').delete().eq('id', id)
    if (error) setError(error.message)
    else void load()
  }

  const exportCsv = () => {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`
    const lines = [
      ['日期', '收支', '金額', '類別', '活動／專案', '備註', '登記人'].join(','),
      ...visible.map((r) =>
        [
          r.occurred_on,
          r.kind === 'income' ? '收入' : '支出',
          r.amount,
          esc(r.category),
          esc(r.project ?? ''),
          esc(r.note ?? ''),
          esc(nameOf(members, r.created_by)),
        ].join(','),
      ),
    ]
    // 加 BOM，Excel 開啟中文才不會亂碼
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `夜城記帳_${projectFilter && projectFilter !== '__none' ? projectFilter : '全部'}_${ymd(new Date())}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const canEdit = (r: Transaction) => profile?.role === 'admin' || r.created_by === profile?.id

  return (
    <section>
      <div className="page-head">
        <h1>記帳</h1>
        <div className="row">
          <select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}>
            <option value="">全部活動／專案</option>
            {projects.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
            <option value="__none">未分類</option>
          </select>
          <button className="ghost small" onClick={exportCsv}>匯出 CSV</button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}

      <div className="stats">
        <div className="stat"><small>收入</small><strong className="pos">{twd(income)}</strong></div>
        <div className="stat"><small>支出</small><strong className="neg">{twd(expense)}</strong></div>
        <div className="stat">
          <small>結餘</small>
          <strong className={income - expense >= 0 ? 'pos' : 'neg'}>{twd(income - expense)}</strong>
        </div>
      </div>

      <form className="inline-form" onSubmit={add}>
        <select value={kind} onChange={(e) => setKind(e.target.value as 'income' | 'expense')}>
          <option value="expense">支出</option>
          <option value="income">收入</option>
        </select>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <input type="number" min="1" placeholder="金額" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <input list="cats" placeholder="類別" value={category} onChange={(e) => setCategory(e.target.value)} />
        <datalist id="cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        <input list="projects" placeholder="活動／專案（選填）" value={project} onChange={(e) => setProject(e.target.value)} />
        <datalist id="projects">{projects.map((p) => <option key={p} value={p} />)}</datalist>
        <input placeholder="備註" value={note} onChange={(e) => setNote(e.target.value)} />
        <button type="submit">記一筆</button>
      </form>

      <table>
        <thead>
          <tr>
            <th>日期</th><th>類別</th><th>活動／專案</th><th>備註</th><th>登記人</th>
            <th className="num">金額</th><th></th>
          </tr>
        </thead>
        <tbody>
          {visible.map((r) => (
            <tr key={r.id}>
              <td>{r.occurred_on}</td>
              <td>{r.category}</td>
              <td>{r.project ?? <span className="muted">—</span>}</td>
              <td>{r.note}</td>
              <td>{nameOf(members, r.created_by)}</td>
              <td className={`num ${r.kind === 'income' ? 'pos' : 'neg'}`}>
                {r.kind === 'income' ? '+' : '−'}{r.amount.toLocaleString('zh-TW')}
              </td>
              <td>{canEdit(r) && <button className="ghost small" onClick={() => remove(r.id)}>刪除</button>}</td>
            </tr>
          ))}
          {visible.length === 0 && (
            <tr><td colSpan={7} className="muted">還沒有紀錄</td></tr>
          )}
        </tbody>
      </table>
    </section>
  )
}
