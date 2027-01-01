import { useMemo, useState } from 'react'
import { ArrowRight, CheckCircle2, HandCoins, Undo2 } from 'lucide-react'
import { supabase, type Profile, type Transaction } from '../../lib/supabase'
import { accountBalances, outstandingByMember, type FinanceData } from '../../lib/finance'
import { nameOf } from '../../lib/members'
import { shortDate, twd, ymd } from '../../lib/date'
import { useUI } from '../../lib/ui'
import { useAuth } from '../../auth/AuthProvider'
import Avatar from '../../components/Avatar'
import MentionText from '../../components/MentionText'
import { plainText } from '../../lib/markdown'

export default function AdvancesTab({
  fin,
  members,
  onOpen,
}: {
  fin: FinanceData
  members: Profile[]
  onOpen: (t: Transaction) => void
}) {
  const { profile } = useAuth()
  const { toast, confirm } = useUI()
  const isAdmin = profile?.role === 'admin'
  const owed = useMemo(() => outstandingByMember(fin.txns), [fin.txns])
  const people = [...owed.entries()]
    .map(([id, list]) => ({ id, list, total: list.reduce((s, t) => s + t.amount, 0) }))
    .sort((a, b) => b.total - a.total)
  const [pick, setPick] = useState<string | null>(null)
  const current = people.find((p) => p.id === pick) ?? people[0] ?? null
  const [unchecked, setUnchecked] = useState<Set<string>>(new Set())
  const activeAccounts = fin.accounts.filter((a) => !a.archived)
  const [accountId, setAccountId] = useState('')
  const [paidOn, setPaidOn] = useState(ymd(new Date()))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const bal = useMemo(() => accountBalances(fin), [fin])

  const totalOwed = people.reduce((s, p) => s + p.total, 0)
  const monthKey = ymd(new Date()).slice(0, 7)
  const repaidThisMonth = fin.reimbursements
    .filter((r) => r.paid_on.startsWith(monthKey))
    .reduce((s, r) => s + r.amount, 0)

  const selectedItems = current ? current.list.filter((t) => !unchecked.has(t.id)) : []
  const selectedTotal = selectedItems.reduce((s, t) => s + t.amount, 0)
  const fromAccount = accountId || activeAccounts[0]?.id || ''

  const toggle = (id: string) =>
    setUnchecked((prev) => {
      const n = new Set(prev)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const reimburse = async () => {
    if (!current || !selectedItems.length || !fromAccount) return
    const who = nameOf(members, current.id)
    const ok = await confirm({
      title: `轉帳 ${twd(selectedTotal)} 給 ${who}？`,
      body: `從「${fin.accounts.find((a) => a.id === fromAccount)?.name}」轉出，${selectedItems.length} 筆代墊會標記為已還。`,
      okLabel: '確認已轉帳',
    })
    if (!ok) return
    setBusy(true)
    const { error } = await supabase.rpc('reimburse', {
      p_member: current.id,
      p_account: fromAccount,
      p_paid_on: paidOn,
      p_note: note.trim() || null,
      p_txn_ids: selectedItems.map((t) => t.id),
    })
    setBusy(false)
    if (error) return toast(error.message, 'error')
    toast(`已登記還款給 ${who}`)
    setNote('')
    setUnchecked(new Set())
    void fin.reload()
  }

  const undo = async (id: string, who: string) => {
    const ok = await confirm({
      title: '撤銷這筆還款？',
      body: `相關代墊會改回「待還」，${who} 的待還金額會加回來。`,
      danger: true,
      okLabel: '撤銷還款',
    })
    if (!ok) return
    const { error } = await supabase.from('reimbursements').delete().eq('id', id)
    if (error) return toast(error.message, 'error')
    toast('已撤銷還款')
    void fin.reload()
  }

  return (
    <>
      <div className="asset-hero">
        <div>
          <small>
            <HandCoins size={13} /> 待還代墊
          </small>
          <strong className={totalOwed ? 'warn-text' : ''}>{twd(totalOwed)}</strong>
          <span className="muted">
            {people.length} 位成員 · {people.reduce((s, p) => s + p.list.length, 0)} 筆
          </span>
        </div>
        <div>
          <small>本月已還</small>
          <strong>{twd(repaidThisMonth)}</strong>
          <span className="muted">
            {fin.reimbursements.filter((r) => r.paid_on.startsWith(monthKey)).length} 次轉帳
          </span>
        </div>
      </div>

      {people.length === 0 ? (
        <div className="empty-state">
          <CheckCircle2 size={22} style={{ color: 'var(--pos)' }} />
          <div>目前沒有待還的代墊。</div>
          <small className="muted">成員自己先付錢時，按右上「登記代墊」記下來。</small>
        </div>
      ) : (
        <div className="advance-layout">
          <div className="advance-people">
            {people.map((p) => {
              const m = members.find((x) => x.id === p.id)
              const oldest = p.list.reduce((o, t) => (t.occurred_on < o ? t.occurred_on : o), p.list[0].occurred_on)
              return (
                <button
                  key={p.id}
                  className={`person-card ${current?.id === p.id ? 'on' : ''}`}
                  onClick={() => {
                    setPick(p.id)
                    setUnchecked(new Set())
                  }}
                >
                  <Avatar profile={m} size={36} />
                  <div className="person-text">
                    <span>{m?.display_name ?? '未知'}</span>
                    <small className="muted">
                      {p.list.length} 筆 · 最早 {shortDate(oldest)}
                    </small>
                  </div>
                  <strong className="warn-text">{twd(p.total)}</strong>
                </button>
              )
            })}
          </div>

          {current && (
            <div className="panel advance-detail">
              <div className="panel-head">
                <h3>{nameOf(members, current.id)} 的代墊</h3>
                <span className="muted small-text">勾選要這次還的項目</span>
              </div>
              <ul className="advance-items">
                {current.list.map((t) => (
                  <li key={t.id}>
                    <input
                      type="checkbox"
                      aria-label={`選取 ${t.category}`}
                      checked={!unchecked.has(t.id)}
                      onChange={() => toggle(t.id)}
                    />
                    <button className="advance-item-body" onClick={() => onOpen(t)}>
                      <span className="muted">{shortDate(t.occurred_on)}</span>
                      <span className="tag expense">{t.category}</span>
                      <span className="ellipsis">{[t.project, plainText(t.note)].filter(Boolean).join(' · ')}</span>
                    </button>
                    <span className="num">{t.amount.toLocaleString('zh-TW')}</span>
                  </li>
                ))}
              </ul>

              {isAdmin ? (
                <div className="repay-box">
                  <div className="repay-flow">
                    <select value={fromAccount} onChange={(e) => setAccountId(e.target.value)}>
                      {activeAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}（{twd(bal.get(a.id) ?? 0)}）
                        </option>
                      ))}
                    </select>
                    <ArrowRight size={18} className="muted" />
                    <span className="repay-to">
                      <Avatar profile={members.find((m) => m.id === current.id)} size={22} />
                      {nameOf(members, current.id)}
                    </span>
                  </div>
                  <div className="props">
                    <span className="prop-label">轉帳日期</span>
                    <input type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
                    <span className="prop-label">備註</span>
                    <input
                      placeholder="例：網銀轉帳末五碼 12345"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </div>
                  <button
                    className="repay-btn"
                    disabled={busy || !selectedItems.length || !fromAccount}
                    onClick={reimburse}
                  >
                    轉帳還款 {twd(selectedTotal)}
                  </button>
                  {!activeAccounts.length && <p className="error small-text">請先到「資產帳戶」建立帳戶。</p>}
                </div>
              ) : (
                <p className="muted small-text">還款由管理員登記。合計 {twd(selectedTotal)}。</p>
              )}
            </div>
          )}
        </div>
      )}

      <div className="section-head">
        <h3>還款紀錄</h3>
      </div>
      <div className="table-panel">
        <table className="repays rtable">
          <thead>
            <tr>
              <th style={{ width: 90 }}>日期</th>
              <th>成員</th>
              <th>從帳戶</th>
              <th>內容</th>
              <th className="num" style={{ width: 120 }}>
                金額
              </th>
              <th style={{ width: 44 }} />
            </tr>
          </thead>
          <tbody>
            {fin.reimbursements.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <div className="empty-state small">還沒有還款紀錄</div>
                </td>
              </tr>
            )}
            {fin.reimbursements.map((r) => {
              const items = fin.txns.filter((t) => t.reimbursement_id === r.id)
              const who = nameOf(members, r.member_id)
              return (
                <tr key={r.id}>
                  <td className="muted">{shortDate(r.paid_on)}</td>
                  <td>
                    <div className="who">
                      <Avatar profile={members.find((m) => m.id === r.member_id)} size={22} />
                      <span>{who}</span>
                    </div>
                  </td>
                  <td className="muted">{fin.accounts.find((a) => a.id === r.account_id)?.name ?? '—'}</td>
                  <td className="muted ellipsis">
                    {items.length} 筆代墊
                    {r.note && (
                      <>
                        {' · '}
                        <MentionText inline text={r.note} onTagClick={null} />
                      </>
                    )}
                  </td>
                  <td className="num neg">−{r.amount.toLocaleString('zh-TW')}</td>
                  <td>
                    {isAdmin && (
                      <button
                        className="icon-btn"
                        title="撤銷還款"
                        aria-label="撤銷還款"
                        onClick={() => undo(r.id, who)}
                      >
                        <Undo2 size={14} />
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
