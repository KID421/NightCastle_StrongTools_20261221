import { useMemo, useState, type FormEvent } from 'react'
import {
  ArrowLeftRight,
  ArrowRight,
  Banknote,
  HandCoins,
  Landmark,
  Pencil,
  Plus,
  Smartphone,
  Trash2,
  Wallet,
} from 'lucide-react'
import { supabase, type Account, type AccountKind, type Profile } from '../../lib/supabase'
import { accountBalances, accountKinds, outstandingByMember, type FinanceData } from '../../lib/finance'
import { nameOf } from '../../lib/members'
import { twd, ymd } from '../../lib/date'
import { useUI } from '../../lib/ui'
import { useAuth } from '../../auth/AuthProvider'
import Drawer from '../../components/Drawer'
import MentionText from '../../components/MentionText'

const kindIcon = { bank: Landmark, cash: Banknote, ewallet: Smartphone, other: Wallet }

interface Movement {
  key: string
  date: string
  label: string
  sub: string
  account: string
  amount: number
  transferId?: string
}

export default function AccountsTab({ fin, members }: { fin: FinanceData; members: Profile[] }) {
  const { profile } = useAuth()
  const { toast, confirm } = useUI()
  const isAdmin = profile?.role === 'admin'
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<Partial<Account> | null>(null)
  const [transferring, setTransferring] = useState(false)

  const bal = useMemo(() => accountBalances(fin), [fin])
  const total = [...bal.values()].reduce((s, v) => s + v, 0)
  const owed = [...outstandingByMember(fin.txns).values()].flat().reduce((s, t) => s + t.amount, 0)
  const accName = (id: string) => fin.accounts.find((a) => a.id === id)?.name ?? '—'

  // 資金異動：收支、還款、帳戶轉帳
  const movements = useMemo<Movement[]>(() => {
    const list: Movement[] = []
    for (const t of fin.txns) {
      if (!t.account_id) continue
      list.push({
        key: `t-${t.id}`,
        date: t.occurred_on,
        label: t.category,
        sub: [t.project, t.note].filter(Boolean).join(' · '),
        account: t.account_id,
        amount: t.kind === 'income' ? t.amount : -t.amount,
      })
    }
    for (const r of fin.reimbursements)
      list.push({
        key: `r-${r.id}`,
        date: r.paid_on,
        label: `還款給 ${nameOf(members, r.member_id)}`,
        sub: r.note ?? '代墊還款',
        account: r.account_id,
        amount: -r.amount,
      })
    for (const x of fin.transfers) {
      const sub = `${accName(x.from_account)} → ${accName(x.to_account)}${x.note ? ` · ${x.note}` : ''}`
      list.push({
        key: `xo-${x.id}`,
        date: x.moved_on,
        label: '帳戶轉出',
        sub,
        account: x.from_account,
        amount: -x.amount,
        transferId: x.id,
      })
      list.push({
        key: `xi-${x.id}`,
        date: x.moved_on,
        label: '帳戶轉入',
        sub,
        account: x.to_account,
        amount: x.amount,
        transferId: x.id,
      })
    }
    return list
      .filter((m) => !selected || m.account === selected)
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
      .slice(0, 40)
  }, [fin, members, selected])

  const removeTransfer = async (id: string) => {
    const ok = await confirm({ title: '刪除這筆帳戶轉帳？', danger: true, okLabel: '刪除' })
    if (!ok) return
    const { error } = await supabase.from('account_transfers').delete().eq('id', id)
    if (error) return toast(error.message, 'error')
    toast('已刪除轉帳')
    void fin.reload()
  }

  const shown = fin.accounts.filter((a) => !a.archived || a.id === selected)

  return (
    <>
      <div className="asset-hero">
        <div>
          <small>夜城總資產</small>
          <strong className={total >= 0 ? '' : 'neg'}>{twd(total)}</strong>
          <span className="muted">{fin.accounts.filter((a) => !a.archived).length} 個帳戶合計</span>
        </div>
        <div>
          <small>
            <HandCoins size={13} /> 待還成員代墊
          </small>
          <strong className={owed ? 'warn-text' : ''}>{twd(owed)}</strong>
          <span className="muted">夜城欠成員的錢</span>
        </div>
        <div>
          <small>扣除代墊後可用</small>
          <strong className={total - owed >= 0 ? 'pos' : 'neg'}>{twd(total - owed)}</strong>
          <span className="muted">總資產 − 待還代墊</span>
        </div>
      </div>

      <div className="section-head">
        <h3>帳戶</h3>
        {isAdmin && (
          <div className="row-left">
            <button className="ghost small" disabled={fin.accounts.length < 2} onClick={() => setTransferring(true)}>
              <ArrowLeftRight size={14} /> 帳戶轉帳
            </button>
            <button className="ghost small" onClick={() => setEditing({ kind: 'bank', opening_balance: 0 })}>
              <Plus size={14} /> 新增帳戶
            </button>
          </div>
        )}
      </div>
      <div className="account-grid">
        {fin.loaded && fin.accounts.length === 0 && (
          <div className="empty-state small">還沒有帳戶{isAdmin ? '，按「新增帳戶」建立夜城的銀行或現金帳戶' : ''}</div>
        )}
        {shown.map((a) => {
          const Icon = kindIcon[a.kind] ?? Wallet
          const b = bal.get(a.id) ?? 0
          return (
            <div
              key={a.id}
              role="button"
              tabIndex={0}
              className={`account-card ${selected === a.id ? 'on' : ''} ${a.archived ? 'archived' : ''}`}
              onClick={() => setSelected(selected === a.id ? null : a.id)}
            >
              <div className="account-top">
                <span className={`account-icon ${a.kind}`}>
                  <Icon size={16} />
                </span>
                <div className="account-name">
                  <span>{a.name}</span>
                  <small className="muted">
                    {accountKinds[a.kind]}
                    {a.archived && ' · 已封存'}
                  </small>
                </div>
                {isAdmin && (
                  <button
                    className="icon-btn"
                    aria-label="編輯帳戶"
                    onClick={(e) => {
                      e.stopPropagation()
                      setEditing(a)
                    }}
                  >
                    <Pencil size={14} />
                  </button>
                )}
              </div>
              <strong className={b < 0 ? 'neg' : ''}>{twd(b)}</strong>
              {total > 0 && (
                <div className="share-track" title={`佔總資產 ${Math.round((Math.max(b, 0) / total) * 100)}%`}>
                  <div style={{ width: `${(Math.max(b, 0) / total) * 100}%` }} />
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className="section-head">
        <h3>資金異動{selected && <span className="muted"> · {accName(selected)}</span>}</h3>
        {selected && (
          <button className="ghost small" onClick={() => setSelected(null)}>
            顯示全部帳戶
          </button>
        )}
      </div>
      <div className="table-panel">
        <table className="moves rtable">
          <tbody>
            {movements.length === 0 && (
              <tr>
                <td colSpan={5}>
                  <div className="empty-state small">還沒有資金異動</div>
                </td>
              </tr>
            )}
            {movements.map((m) => (
              <tr key={m.key}>
                <td className="muted" style={{ width: 70 }}>
                  {m.date.slice(5).replace('-', '/')}
                </td>
                <td>
                  <div>{m.label}</div>
                  {m.sub && <MentionText inline className="muted small-text" text={m.sub} onTagClick={null} />}
                </td>
                <td className="muted" style={{ width: 160 }}>
                  {accName(m.account)}
                </td>
                <td className={`num ${m.amount >= 0 ? 'pos' : 'neg'}`} style={{ width: 130 }}>
                  {m.amount >= 0 ? '+' : '−'}
                  {Math.abs(m.amount).toLocaleString('zh-TW')}
                </td>
                <td style={{ width: 44 }}>
                  {isAdmin && m.transferId && m.amount < 0 && (
                    <button className="icon-btn" aria-label="刪除轉帳" onClick={() => removeTransfer(m.transferId!)}>
                      <Trash2 size={14} />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <AccountDrawer
          account={editing}
          balance={editing.id ? (bal.get(editing.id) ?? 0) : null}
          onClose={() => setEditing(null)}
          onSaved={(msg) => {
            setEditing(null)
            toast(msg)
            void fin.reload()
          }}
        />
      )}
      {transferring && (
        <TransferDrawer
          accounts={fin.accounts.filter((a) => !a.archived)}
          balances={bal}
          onClose={() => setTransferring(false)}
          onSaved={() => {
            setTransferring(false)
            toast('已登記帳戶轉帳')
            void fin.reload()
          }}
        />
      )}
    </>
  )
}

function AccountDrawer({
  account,
  balance,
  onClose,
  onSaved,
}: {
  account: Partial<Account>
  balance: number | null
  onClose: () => void
  onSaved: (msg: string) => void
}) {
  const [name, setName] = useState(account.name ?? '')
  const [kind, setKind] = useState<AccountKind>(account.kind ?? 'bank')
  const [opening, setOpening] = useState(String(account.opening_balance ?? 0))
  const [archived, setArchived] = useState(account.archived ?? false)
  const [error, setError] = useState<string | null>(null)

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return setError('請輸入帳戶名稱')
    const row = { name: name.trim(), kind, opening_balance: Math.round(Number(opening) || 0), archived }
    const { error } = account.id
      ? await supabase.from('accounts').update(row).eq('id', account.id)
      : await supabase.from('accounts').insert(row)
    if (error) return setError(error.message)
    onSaved(account.id ? '已更新帳戶' : '已新增帳戶')
  }

  return (
    <Drawer
      title={account.id ? '編輯帳戶' : '新增帳戶'}
      onClose={onClose}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <button className="ghost" onClick={onClose}>
            取消
          </button>
          <button type="submit" form="account-form">
            儲存
          </button>
        </>
      }
    >
      <form id="account-form" className="txn-form" onSubmit={save}>
        <div className="props">
          <span className="prop-label">名稱</span>
          <input autoFocus placeholder="例：國泰世華、零用金" value={name} onChange={(e) => setName(e.target.value)} />
          <span className="prop-label">類型</span>
          <div className="seg">
            {(Object.keys(accountKinds) as AccountKind[]).map((k) => (
              <button type="button" key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
                {accountKinds[k]}
              </button>
            ))}
          </div>
          <span className="prop-label">開帳餘額</span>
          <input
            inputMode="numeric"
            value={opening}
            onChange={(e) => setOpening(e.target.value.replace(/[^\d-]/g, ''))}
          />
        </div>
        <p className="muted small-text">
          開帳餘額是開始用這個平台記帳時，帳戶裡原本有的錢。之後的收支、還款與轉帳會自動加減。
        </p>
        {balance !== null && (
          <p className="muted small-text">
            目前餘額：<strong>{twd(balance)}</strong>
          </p>
        )}
        {account.id && (
          <label className="check">
            <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />
            封存這個帳戶（不再出現在選單，但保留紀錄）
          </label>
        )}
        {error && <p className="error">{error}</p>}
      </form>
    </Drawer>
  )
}

function TransferDrawer({
  accounts,
  balances,
  onClose,
  onSaved,
}: {
  accounts: Account[]
  balances: Map<string, number>
  onClose: () => void
  onSaved: () => void
}) {
  const [from, setFrom] = useState(accounts[0]?.id ?? '')
  const [to, setTo] = useState(accounts[1]?.id ?? '')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(ymd(new Date()))
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const n = Math.round(Number(amount))
    if (!n || n <= 0) return setError('請輸入金額')
    if (from === to) return setError('轉出與轉入帳戶不能相同')
    const { error } = await supabase
      .from('account_transfers')
      .insert({ from_account: from, to_account: to, amount: n, moved_on: date, note: note.trim() || null })
    if (error) return setError(error.message)
    onSaved()
  }

  const opt = (a: Account) => (
    <option key={a.id} value={a.id}>
      {a.name}（{twd(balances.get(a.id) ?? 0)}）
    </option>
  )

  return (
    <Drawer
      title="帳戶轉帳"
      onClose={onClose}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <button className="ghost" onClick={onClose}>
            取消
          </button>
          <button type="submit" form="transfer-form">
            轉帳
          </button>
        </>
      }
    >
      <form id="transfer-form" className="txn-form" onSubmit={save}>
        <label className="amount-input">
          <span>NT$</span>
          <input
            autoFocus
            inputMode="numeric"
            placeholder="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))}
          />
        </label>
        <div className="transfer-flow">
          <select value={from} onChange={(e) => setFrom(e.target.value)}>
            {accounts.map(opt)}
          </select>
          <ArrowRight size={18} className="muted" />
          <select value={to} onChange={(e) => setTo(e.target.value)}>
            {accounts.map(opt)}
          </select>
        </div>
        <div className="props">
          <span className="prop-label">日期</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <span className="prop-label">備註</span>
          <input placeholder="例：零用金存回銀行" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <p className="muted small-text">帳戶間轉帳不算收入或支出，總資產不變。</p>
        {error && <p className="error">{error}</p>}
      </form>
    </Drawer>
  )
}
