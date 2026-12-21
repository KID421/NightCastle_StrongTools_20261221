import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { ChevronLeft, ChevronRight, Download, Plus, Search, Trash2 } from 'lucide-react'
import { supabase, type Transaction } from '../lib/supabase'
import { nameOf, useMembers } from '../lib/members'
import { twd, ymd } from '../lib/date'
import { useRealtime } from '../lib/realtime'
import { useUI } from '../lib/ui'
import { useAuth } from '../auth/AuthProvider'
import Drawer from '../components/Drawer'

const defaultCategories = {
  expense: ['場地', '餐飲', '交通', '住宿', '器材', '獎品', '行銷', '雜支'],
  income: ['報名費', '贊助', '周邊販售', '補助', '其他收入'],
}
const payMethods = ['現金', '轉帳', '信用卡', 'LINE Pay', '其他']

// 圖表色（深色模式驗證過的類別色：1 藍、2 橘）
const C_INCOME = '#338ced'
const C_EXPENSE = '#e76624'

const monthKey = (s: string) => s.slice(0, 7)

export default function Ledger() {
  const { profile } = useAuth()
  const { toast, confirm } = useUI()
  const members = useMembers()
  const [rows, setRows] = useState<Transaction[]>([])
  const [loaded, setLoaded] = useState(false)
  const [month, setMonth] = useState<string | null>(() => ymd(new Date()).slice(0, 7)) // null = 全部期間
  const [project, setProject] = useState('')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Partial<Transaction> | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('transactions')
      .select('*')
      .order('occurred_on', { ascending: false })
      .order('created_at', { ascending: false })
    if (error) toast(error.message, 'error')
    else setRows(data as Transaction[])
    setLoaded(true)
  }, [toast])

  useEffect(() => {
    void load()
  }, [load])
  useRealtime('transactions', load)

  const projects = useMemo(
    () => [...new Set(rows.map((r) => r.project).filter((p): p is string => Boolean(p)))].sort(),
    [rows],
  )

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter((r) => {
      if (month && monthKey(r.occurred_on) !== month) return false
      if (project === '__none' ? r.project : project && r.project !== project) return false
      if (q && !`${r.category} ${r.project ?? ''} ${r.note ?? ''}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [rows, month, project, query])

  const sum = (list: Transaction[], kind: 'income' | 'expense') =>
    list.filter((r) => r.kind === kind).reduce((s, r) => s + r.amount, 0)
  const income = sum(visible, 'income')
  const expense = sum(visible, 'expense')

  const byCategory = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of visible) if (r.kind === 'expense') m.set(r.category, (m.get(r.category) ?? 0) + r.amount)
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [visible])

  // 近 6 個月（以目前月份為結尾），套用活動篩選
  const trend = useMemo(() => {
    const end = month ? new Date(`${month}-01T00:00`) : new Date()
    const months = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(end.getFullYear(), end.getMonth() - 5 + i, 1)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    })
    const base = rows.filter((r) => (project === '__none' ? !r.project : !project || r.project === project))
    return months.map((m) => {
      const list = base.filter((r) => monthKey(r.occurred_on) === m)
      return { m, income: sum(list, 'income'), expense: sum(list, 'expense') }
    })
  }, [rows, month, project])

  const projectSummary = useMemo(
    () =>
      projects
        .map((p) => {
          const list = rows.filter((r) => r.project === p)
          const inc = sum(list, 'income')
          const exp = sum(list, 'expense')
          const last = list[0]?.occurred_on ?? ''
          return { p, inc, exp, net: inc - exp, last }
        })
        .sort((a, b) => (a.last < b.last ? 1 : -1)),
    [projects, rows],
  )

  const shiftMonth = (n: number) => {
    const base = month ? new Date(`${month}-01T00:00`) : new Date()
    const d = new Date(base.getFullYear(), base.getMonth() + n, 1)
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }

  const canEdit = (r: Partial<Transaction>) => !r.id || profile?.role === 'admin' || r.created_by === profile?.id

  const exportCsv = () => {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`
    const lines = [
      ['日期', '收支', '金額', '類別', '活動／專案', '付款方式', '備註', '登記人'].join(','),
      ...visible.map((r) =>
        [
          r.occurred_on,
          r.kind === 'income' ? '收入' : '支出',
          r.amount,
          esc(r.category),
          esc(r.project ?? ''),
          esc(r.payment_method ?? ''),
          esc(r.note ?? ''),
          esc(nameOf(members, r.created_by)),
        ].join(','),
      ),
    ]
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `夜城記帳_${project && project !== '__none' ? project : '全部'}_${month ?? '全部期間'}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const remove = async (r: Partial<Transaction>) => {
    const ok = await confirm({
      title: '刪除這筆紀錄？',
      body: `${r.category} ${twd(r.amount ?? 0)}，刪除後無法復原。`,
      danger: true,
      okLabel: '刪除',
    })
    if (!ok || !r.id) return
    const { error } = await supabase.from('transactions').delete().eq('id', r.id)
    if (error) return toast(error.message, 'error')
    setEditing(null)
    toast('已刪除紀錄')
    void load()
  }

  const monthLabel = month ? `${month.slice(0, 4)} 年 ${Number(month.slice(5))} 月` : '全部期間'
  const maxCat = Math.max(1, ...byCategory.map(([, v]) => v))
  const maxTrend = Math.max(1, ...trend.flatMap((t) => [t.income, t.expense]))

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1>記帳</h1>
          <p className="muted sub">依月份與活動查看收支，點任一筆可以編輯。</p>
        </div>
        <div className="row-left">
          <button className="ghost" onClick={exportCsv}>
            <Download size={15} /> 匯出 CSV
          </button>
          <button
            onClick={() =>
              setEditing({
                kind: 'expense',
                occurred_on: ymd(new Date()),
                project: project && project !== '__none' ? project : null,
              })
            }
          >
            <Plus size={16} /> 記一筆
          </button>
        </div>
      </div>

      <div className="toolbar">
        <div className="row-left">
          <button className="icon-btn" aria-label="上個月" onClick={() => shiftMonth(-1)}>
            <ChevronLeft size={18} />
          </button>
          <strong className="cal-title">{monthLabel}</strong>
          <button className="icon-btn" aria-label="下個月" onClick={() => shiftMonth(1)}>
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="seg">
          <button
            className={month === ymd(new Date()).slice(0, 7) ? 'on' : ''}
            onClick={() => setMonth(ymd(new Date()).slice(0, 7))}
          >
            本月
          </button>
          <button className={month === null ? 'on' : ''} onClick={() => setMonth(null)}>
            全部期間
          </button>
        </div>
        <select value={project} onChange={(e) => setProject(e.target.value)}>
          <option value="">全部活動／專案</option>
          {projects.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
          <option value="__none">未分類</option>
        </select>
        <label className="search">
          <Search size={15} />
          <input placeholder="搜尋類別、備註…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>

      <div className="stats">
        <div className="stat">
          <small>收入</small>
          <strong className="pos">{twd(income)}</strong>
          <span className="muted">{visible.filter((r) => r.kind === 'income').length} 筆</span>
        </div>
        <div className="stat">
          <small>支出</small>
          <strong className="neg">{twd(expense)}</strong>
          <span className="muted">{visible.filter((r) => r.kind === 'expense').length} 筆</span>
        </div>
        <div className="stat">
          <small>結餘</small>
          <strong className={income - expense >= 0 ? 'pos' : 'neg'}>{twd(income - expense)}</strong>
          <span className="muted">{income ? `支出佔收入 ${Math.round((expense / income) * 100)}%` : '—'}</span>
        </div>
      </div>

      <div className="charts">
        <div className="panel">
          <h3>近 6 個月收支</h3>
          <div className="legend">
            <span>
              <i style={{ background: C_INCOME }} /> 收入
            </span>
            <span>
              <i style={{ background: C_EXPENSE }} /> 支出
            </span>
          </div>
          <div className="vbars" role="img" aria-label="近六個月收支長條圖">
            {trend.map((t) => (
              <div key={t.m} className={`vbar-group ${t.m === month ? 'current' : ''}`} onClick={() => setMonth(t.m)}>
                <div className="vbar-pair">
                  <div className="vbar" style={{ height: `${(t.income / maxTrend) * 100}%`, background: C_INCOME }}>
                    <span className="tip">收入 {twd(t.income)}</span>
                  </div>
                  <div className="vbar" style={{ height: `${(t.expense / maxTrend) * 100}%`, background: C_EXPENSE }}>
                    <span className="tip">支出 {twd(t.expense)}</span>
                  </div>
                </div>
                <small>{Number(t.m.slice(5))} 月</small>
              </div>
            ))}
          </div>
        </div>

        <div className="panel">
          <h3>支出類別</h3>
          {byCategory.length === 0 && <div className="empty-state small">這段期間沒有支出</div>}
          <div className="hbars">
            {byCategory.slice(0, 8).map(([cat, v]) => (
              <div key={cat} className="hbar-row" title={`${cat} ${twd(v)}`}>
                <span className="hbar-label">{cat}</span>
                <div className="hbar-track">
                  <div className="hbar" style={{ width: `${(v / maxCat) * 100}%`, background: C_EXPENSE }} />
                </div>
                <span className="hbar-value">
                  {twd(v)} <small className="muted">{Math.round((v / expense) * 100)}%</small>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {projectSummary.length > 0 && (
        <div className="project-cards">
          {projectSummary.map((s) => (
            <button
              key={s.p}
              className={`project-card ${project === s.p ? 'on' : ''}`}
              onClick={() => {
                setProject(project === s.p ? '' : s.p)
                setMonth(null)
              }}
            >
              <span className="project-name">{s.p}</span>
              <strong className={s.net >= 0 ? 'pos' : 'neg'}>{twd(s.net)}</strong>
              <small className="muted">
                收 {s.inc.toLocaleString('zh-TW')} · 支 {s.exp.toLocaleString('zh-TW')}
              </small>
            </button>
          ))}
        </div>
      )}

      <div className="table-panel">
        <table className="ledger">
          <thead>
            <tr>
              <th style={{ width: 110 }}>日期</th>
              <th>類別</th>
              <th>活動／專案</th>
              <th>備註</th>
              <th style={{ width: 110 }}>登記人</th>
              <th className="num" style={{ width: 130 }}>
                金額
              </th>
            </tr>
          </thead>
          <tbody>
            {!loaded &&
              Array.from({ length: 3 }, (_, i) => (
                <tr key={i}>
                  <td colSpan={6}>
                    <div className="skeleton" style={{ height: 18 }} />
                  </td>
                </tr>
              ))}
            {visible.map((r) => (
              <tr key={r.id} className="clickable" onClick={() => setEditing(r)}>
                <td className="muted">{r.occurred_on.slice(5).replace('-', '/')}</td>
                <td>
                  <span className={`tag ${r.kind}`}>{r.category}</span>
                </td>
                <td>{r.project ?? <span className="muted">—</span>}</td>
                <td className="muted ellipsis">
                  {r.payment_method && <span className="tag">{r.payment_method}</span>} {r.note}
                </td>
                <td className="muted">{nameOf(members, r.created_by)}</td>
                <td className={`num ${r.kind === 'income' ? 'pos' : 'neg'}`}>
                  {r.kind === 'income' ? '+' : '−'}
                  {r.amount.toLocaleString('zh-TW')}
                </td>
              </tr>
            ))}
            {loaded && visible.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <div className="empty-state small">這段期間沒有紀錄，按「記一筆」開始</div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {editing && (
        <TxnDrawer
          key={editing.id ?? 'new'}
          txn={editing}
          projects={projects}
          categories={rows}
          readOnly={!canEdit(editing)}
          creator={editing.created_by ? nameOf(members, editing.created_by) : null}
          onClose={() => setEditing(null)}
          onDelete={() => remove(editing)}
          onSaved={(msg) => {
            setEditing(null)
            toast(msg)
            void load()
          }}
        />
      )}
    </section>
  )
}

function TxnDrawer({
  txn,
  projects,
  categories,
  readOnly,
  creator,
  onClose,
  onDelete,
  onSaved,
}: {
  txn: Partial<Transaction>
  projects: string[]
  categories: Transaction[]
  readOnly: boolean
  creator: string | null
  onClose: () => void
  onDelete: () => void
  onSaved: (msg: string) => void
}) {
  const [kind, setKind] = useState<'income' | 'expense'>(txn.kind ?? 'expense')
  const [amount, setAmount] = useState(txn.amount ? String(txn.amount) : '')
  const [date, setDate] = useState(txn.occurred_on ?? ymd(new Date()))
  const [category, setCategory] = useState(txn.category ?? '')
  const [project, setProject] = useState(txn.project ?? '')
  const [pay, setPay] = useState(txn.payment_method ?? '')
  const [note, setNote] = useState(txn.note ?? '')
  const [error, setError] = useState<string | null>(null)

  const cats = [
    ...new Set([...defaultCategories[kind], ...categories.filter((r) => r.kind === kind).map((r) => r.category)]),
  ]

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const n = Math.round(Number(amount))
    if (!n || n <= 0) return setError('請輸入金額')
    if (!category.trim()) return setError('請選擇或輸入類別')
    const row = {
      kind,
      amount: n,
      occurred_on: date,
      category: category.trim(),
      project: project.trim() || null,
      payment_method: pay || null,
      note: note.trim() || null,
    }
    const { error } = txn.id
      ? await supabase.from('transactions').update(row).eq('id', txn.id)
      : await supabase.from('transactions').insert(row)
    if (error) return setError(error.message)
    onSaved(txn.id ? '已更新紀錄' : '已記一筆')
  }

  return (
    <Drawer
      title={txn.id ? '編輯紀錄' : '記一筆'}
      onClose={onClose}
      footer={
        <>
          {txn.id && !readOnly && (
            <button className="ghost danger" type="button" onClick={onDelete}>
              <Trash2 size={15} /> 刪除
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button className="ghost" type="button" onClick={onClose}>
            取消
          </button>
          {!readOnly && (
            <button type="submit" form="txn-form">
              儲存
            </button>
          )}
        </>
      }
    >
      <form id="txn-form" className="txn-form" onSubmit={save}>
        <fieldset disabled={readOnly}>
          <div className="seg wide">
            <button type="button" className={kind === 'expense' ? 'on neg' : ''} onClick={() => setKind('expense')}>
              支出
            </button>
            <button type="button" className={kind === 'income' ? 'on pos' : ''} onClick={() => setKind('income')}>
              收入
            </button>
          </div>

          <label className="amount-input">
            <span>NT$</span>
            <input
              autoFocus={!txn.id}
              inputMode="numeric"
              placeholder="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))}
            />
          </label>

          <span className="prop-label">類別</span>
          <div className="chips">
            {cats.map((c) => (
              <button
                type="button"
                key={c}
                className={`chip-btn ${category === c ? 'on' : ''}`}
                onClick={() => setCategory(c)}
              >
                {c}
              </button>
            ))}
          </div>
          <input
            placeholder="或輸入其他類別"
            value={cats.includes(category) ? '' : category}
            onChange={(e) => setCategory(e.target.value)}
          />

          <div className="props">
            <span className="prop-label">日期</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            <span className="prop-label">活動／專案</span>
            <input
              list="ledger-projects"
              placeholder="例：宜蘭 Game Jam"
              value={project}
              onChange={(e) => setProject(e.target.value)}
            />
            <datalist id="ledger-projects">
              {projects.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
            <span className="prop-label">付款方式</span>
            <select value={pay} onChange={(e) => setPay(e.target.value)}>
              <option value="">未填</option>
              {payMethods.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </div>

          <span className="prop-label">備註</span>
          <textarea
            rows={3}
            placeholder="例：48 人報名、發票號碼…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </fieldset>
        {readOnly && <p className="muted">這筆由 {creator} 登記，只有本人或管理員可以修改。</p>}
        {error && <p className="error">{error}</p>}
      </form>
    </Drawer>
  )
}
