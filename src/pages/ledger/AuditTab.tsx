import { useCallback, useEffect, useState } from 'react'
import { History } from 'lucide-react'
import { supabase, type AuditEntry, type Profile, type Transaction } from '../../lib/supabase'
import { auditActions, describeChanges, financeTables } from '../../lib/audit'
import type { FinanceData } from '../../lib/finance'
import { useRealtime } from '../../lib/realtime'
import { useUI } from '../../lib/ui'
import AuditList from '../../components/AuditList'

const PAGE = 100

/** 記帳操作紀錄：誰在什麼時候新增、修改、刪除了什麼 */
export default function AuditTab({
  fin,
  members,
  onOpen,
}: {
  fin: FinanceData
  members: Profile[]
  onOpen: (t: Transaction) => void
}) {
  const { toast } = useUI()
  const [rows, setRows] = useState<AuditEntry[]>([])
  const [loaded, setLoaded] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const [who, setWho] = useState('')
  const [action, setAction] = useState('')
  const [table, setTable] = useState('')

  const load = useCallback(async () => {
    let q = supabase.from('audit_log').select('*').order('at', { ascending: false }).limit(limit)
    if (who) q = who === 'system' ? q.is('actor', null) : q.eq('actor', who)
    if (action) q = q.eq('action', action)
    q = table ? q.eq('table_name', table) : q.in('table_name', Object.keys(financeTables))
    const { data, error } = await q
    if (error)
      toast(error.message.includes('audit_log') ? '請先在 Supabase 執行 0012_audit_log.sql' : error.message, 'error')
    setRows((data as AuditEntry[]) ?? [])
    setLoaded(true)
  }, [limit, who, action, table, toast])

  useEffect(() => {
    void load()
  }, [load])
  useRealtime('audit_log', load)

  const ctx = { accounts: fin.accounts, members }

  const txnOf = (e: AuditEntry) =>
    e.table_name === 'transactions' ? fin.txns.find((t) => t.id === e.record_id) : undefined

  return (
    <div className="audit-tab">
      <div className="toolbar">
        <select value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="">所有人</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.display_name}
            </option>
          ))}
          <option value="system">系統（自動入帳）</option>
        </select>
        <select value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">所有動作</option>
          <option value="insert">新增</option>
          <option value="update">修改</option>
          <option value="delete">刪除</option>
        </select>
        <select value={table} onChange={(e) => setTable(e.target.value)}>
          <option value="">所有項目</option>
          {Object.entries(financeTables).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <span className="muted small-text">紀錄由資料庫自動產生，任何人都無法修改或刪除。</span>
      </div>

      {!loaded && <div className="skeleton" style={{ height: 160 }} />}
      {loaded && rows.length === 0 && (
        <div className="empty-state">
          <History size={26} />
          <span>還沒有操作紀錄。之後新增、修改、刪除收支都會記在這裡。</span>
        </div>
      )}

      <AuditList
        rows={rows}
        ctx={ctx}
        canOpen={(e) => !!txnOf(e)}
        onOpen={(e) => {
          const t = txnOf(e)
          if (t) onOpen(t)
        }}
      />

      {rows.length >= limit && (
        <button className="ghost load-more" onClick={() => setLimit((l) => l + PAGE)}>
          載入更早的紀錄
        </button>
      )}
    </div>
  )
}

/** 單筆收支的修改歷史（放在編輯面板底部） */
export function RecordHistory({ recordId, ctx }: { recordId: string; ctx: Parameters<typeof describeChanges>[1] }) {
  const [rows, setRows] = useState<AuditEntry[] | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    supabase
      .from('audit_log')
      .select('*')
      .eq('table_name', 'transactions')
      .eq('record_id', recordId)
      .order('at', { ascending: false })
      .then(({ data }) => setRows((data as AuditEntry[]) ?? []))
  }, [open, recordId])

  return (
    <details className="record-history" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>
        <History size={14} /> 修改歷史
      </summary>
      {rows === null && open && <div className="skeleton" style={{ height: 40 }} />}
      {rows?.length === 0 && <p className="muted small-text">沒有紀錄（這筆可能在啟用操作紀錄之前建立）</p>}
      <ul className="audit-changes">
        {rows?.map((e) => {
          const who = ctx.members.find((m) => m.id === e.actor)?.display_name ?? (e.actor ? '已離開的成員' : '系統')
          const when = new Date(e.at).toLocaleString('zh-TW', {
            hour12: false,
            month: 'numeric',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
          const changes = describeChanges(e, ctx)
          return (
            <li key={e.id} className="history-item">
              <span className="muted">{when}</span>
              <span>
                {who} {auditActions[e.action].label}
                {changes.length > 0 && '：' + changes.map((c) => `${c.field} ${c.from === undefined ? '' : `${c.from} → `}${c.to}`).join('、')}
              </span>
            </li>
          )
        })}
      </ul>
    </details>
  )
}
