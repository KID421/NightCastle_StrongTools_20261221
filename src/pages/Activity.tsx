import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { History, Search } from 'lucide-react'
import { supabase, type AuditEntry } from '../lib/supabase'
import { auditPath, auditTables, type AuditContext } from '../lib/audit'
import { useRealtime } from '../lib/realtime'
import { useUI } from '../lib/ui'
import { useAuth } from '../auth/AuthProvider'
import AuditList from '../components/AuditList'

const PAGE = 100

/** 編輯紀錄：全站誰在什麼時候做了什麼（資料庫觸發器自動產生，見 0027） */
export default function Activity() {
  const { toast } = useUI()
  const { profile } = useAuth()
  const navigate = useNavigate()
  const [ctx, setCtx] = useState<AuditContext>({ accounts: [], members: [], projects: [] })
  const [rows, setRows] = useState<AuditEntry[]>([])
  const [loaded, setLoaded] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const [who, setWho] = useState('')
  const [table, setTable] = useState('')
  const [action, setAction] = useState('')
  const [day, setDay] = useState('')
  const [text, setText] = useState('')
  const [term, setTerm] = useState('')

  // 名稱對照：成員（含一般成員）、活動、帳戶
  useEffect(() => {
    void Promise.all([
      supabase.from('profiles').select('*').order('display_name'),
      supabase.from('projects').select('id,name'),
      supabase.from('accounts').select('*'),
    ]).then(([m, p, a]) => setCtx({ members: m.data ?? [], projects: p.data ?? [], accounts: a.data ?? [] }))
  }, [])

  useEffect(() => {
    const t = setTimeout(() => setTerm(text.trim()), 250)
    return () => clearTimeout(t)
  }, [text])

  const request = useRef(0)
  const load = useCallback(async () => {
    const mine = ++request.current
    let q = supabase.from('audit_log').select('*').order('at', { ascending: false }).limit(limit)
    if (who) q = who === 'system' ? q.is('actor', null) : q.eq('actor', who)
    if (table) q = q.eq('table_name', table)
    if (action) q = q.eq('action', action)
    if (day) {
      const from = new Date(`${day}T00:00:00`)
      const to = new Date(from)
      to.setDate(to.getDate() + 1)
      q = q.gte('at', from.toISOString()).lt('at', to.toISOString())
    }
    if (term) q = q.ilike('label', `%${term.replace(/[\\%_]/g, '\\$&')}%`)
    const { data, error } = await q
    // 篩選切換得快時，只採用最後一次查詢的結果
    if (mine !== request.current) return
    if (error) toast(/label|audit_log/.test(error.message) ? '請先在 Supabase 執行 0027_activity_log' : error.message, 'error')
    setRows((data as AuditEntry[]) ?? [])
    setLoaded(true)
  }, [limit, who, table, action, day, term, toast])

  useEffect(() => {
    void load()
  }, [load])
  useRealtime('audit_log', load)

  const filtered = !!(who || table || action || day || term)
  const clear = () => {
    setWho('')
    setTable('')
    setAction('')
    setDay('')
    setText('')
    setTerm('')
  }

  return (
    <section className="page audit-tab">
      <div className="page-head">
        <div>
          <h1>編輯紀錄</h1>
          <p className="muted page-sub">誰在什麼時候新增、修改、刪除了什麼。紀錄自動產生，無法從網站修改或刪除。</p>
        </div>
      </div>

      <div className="toolbar">
        <label className="search">
          <Search size={15} />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="搜尋名稱" aria-label="搜尋名稱" />
        </label>
        <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="成員">
          <option value="">所有人</option>
          {ctx.members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.display_name ?? '未命名'}
            </option>
          ))}
          <option value="system">系統與訪客</option>
        </select>
        <select value={table} onChange={(e) => setTable(e.target.value)} aria-label="項目">
          <option value="">所有項目</option>
          {Object.entries(auditTables)
            .filter(([k]) => !['notify_settings', 'resource_links', 'ai_docs', 'ai_settings'].includes(k) || profile?.role === 'admin')
            .map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
        </select>
        <select value={action} onChange={(e) => setAction(e.target.value)} aria-label="動作">
          <option value="">所有動作</option>
          <option value="insert">新增</option>
          <option value="update">修改</option>
          <option value="delete">刪除</option>
        </select>
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="日期" />
        {filtered && (
          <button className="ghost small" onClick={clear}>
            清除篩選
          </button>
        )}
      </div>

      {!loaded && <div className="skeleton" style={{ height: 160 }} />}
      {loaded && rows.length === 0 && (
        <div className="empty-state">
          <History size={26} />
          <p>{filtered ? '沒有符合條件的紀錄' : '還沒有紀錄。之後的新增、修改、刪除都會記在這裡。'}</p>
        </div>
      )}
      <AuditList
        rows={rows}
        ctx={ctx}
        canOpen={(e) => auditPath(e) !== null}
        onOpen={(e) => navigate(auditPath(e)!)}
      />
      {rows.length >= limit && (
        <button className="ghost load-more" onClick={() => setLimit((l) => l + PAGE)}>
          載入更早的紀錄
        </button>
      )}
    </section>
  )
}
