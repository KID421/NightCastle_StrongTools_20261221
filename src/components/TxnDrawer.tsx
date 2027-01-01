import { useState, type FormEvent } from 'react'
import { Trash2, Landmark, HandCoins, CheckCircle2 } from 'lucide-react'
import { supabase, type Account, type Profile, type Transaction } from '../lib/supabase'
import { ymd } from '../lib/date'
import Drawer from './Drawer'
import ReceiptsField from './ReceiptsField'
import { removeReceipts } from '../lib/receipts'
import { resolveProjectId, useProjects } from '../lib/projects'
import { RecordHistory } from '../pages/ledger/AuditTab'
import MdPreview from './MdPreview'

const defaultCategories = {
  expense: ['場地', '餐飲', '交通', '住宿', '器材', '獎品', '行銷', '雜支'],
  income: ['報名費', '贊助', '周邊販售', '補助', '其他收入'],
}
const payMethods = ['現金', '轉帳', '信用卡', 'LINE Pay', '其他']

export default function TxnDrawer({
  txn,
  projects,
  categories,
  accounts,
  members,
  meId,
  repaidOn,
  readOnly,
  creator,
  onClose,
  onDelete,
  onSaved,
}: {
  txn: Partial<Transaction>
  projects: string[]
  categories: Transaction[]
  accounts: Account[]
  members: Profile[]
  meId: string | undefined
  repaidOn: string | null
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
  // 新紀錄先產生 id，讓圖片可以在儲存前就上傳
  const [txnId] = useState(() => txn.id ?? crypto.randomUUID())
  const original = txn.attachments ?? []
  const [files, setFiles] = useState<string[]>(original)
  const [uploaded, setUploaded] = useState<string[]>([])
  const activeAccounts = accounts.filter((a) => !a.archived || a.id === txn.account_id)
  // 付款來源：夜城帳戶或成員代墊
  const [source, setSource] = useState<'account' | 'advance'>(txn.paid_by ? 'advance' : 'account')
  const [accountId, setAccountId] = useState(txn.account_id ?? activeAccounts[0]?.id ?? '')
  const [paidBy, setPaidBy] = useState(txn.paid_by ?? meId ?? '')
  const repaid = Boolean(txn.reimbursement_id)
  const isAdvance = kind === 'expense' && source === 'advance'
  const { projects: projectRows } = useProjects()
  const projectNames = [
    ...new Set([...projectRows.filter((p) => p.status !== 'archived').map((p) => p.name), ...projects]),
  ]

  const cats = [
    ...new Set([...defaultCategories[kind], ...categories.filter((r) => r.kind === kind).map((r) => r.category)]),
  ]

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const n = Math.round(Number(amount))
    if (!n || n <= 0) return setError('請輸入金額')
    if (!category.trim()) return setError('請選擇或輸入類別')
    if (isAdvance && !paidBy) return setError('請選擇代墊的成員')
    if (!isAdvance && !accountId && accounts.length) return setError('請選擇帳戶')
    let projectId: string | null
    try {
      projectId = await resolveProjectId(project, projectRows)
    } catch (err) {
      return setError(`無法建立活動專案：${(err as Error).message}`)
    }
    const row = {
      kind,
      amount: n,
      occurred_on: date,
      category: category.trim(),
      project: project.trim() || null,
      project_id: projectId,
      payment_method: pay || null,
      note: note.trim() || null,
      account_id: isAdvance ? null : accountId || null,
      paid_by: isAdvance ? paidBy : null,
      attachments: files,
    }
    const { error } = txn.id
      ? await supabase.from('transactions').update(row).eq('id', txn.id)
      : await supabase.from('transactions').insert({ ...row, id: txnId })
    if (error) return setError(error.message)
    // 清掉被移除的圖片（失敗不影響紀錄本身）
    const dropped = [...original, ...uploaded].filter((p) => !files.includes(p))
    removeReceipts(dropped).catch(() => {})
    onSaved(txn.id ? '已更新紀錄' : '已記一筆')
  }

  const cancel = () => {
    // 取消時把這次新上傳、還沒存的圖片刪掉
    removeReceipts(uploaded).catch(() => {})
    onClose()
  }

  return (
    <Drawer
      title={txn.id ? '編輯紀錄' : '記一筆'}
      onClose={cancel}
      footer={
        <>
          {txn.id && !readOnly && !repaid && (
            <button className="ghost danger" type="button" onClick={onDelete}>
              <Trash2 size={15} /> 刪除
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button className="ghost" type="button" onClick={cancel}>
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
            <button
              type="button"
              disabled={repaid}
              className={kind === 'expense' ? 'on neg' : ''}
              onClick={() => setKind('expense')}
            >
              支出
            </button>
            <button
              type="button"
              disabled={repaid}
              className={kind === 'income' ? 'on pos' : ''}
              onClick={() => setKind('income')}
            >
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
              disabled={repaid}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))}
            />
          </label>

          {kind === 'expense' && (
            <div className="seg wide">
              <button
                type="button"
                className={source === 'account' ? 'on' : ''}
                disabled={repaid}
                onClick={() => setSource('account')}
              >
                <Landmark size={14} /> 夜城帳戶付款
              </button>
              <button
                type="button"
                className={source === 'advance' ? 'on' : ''}
                disabled={repaid}
                onClick={() => setSource('advance')}
              >
                <HandCoins size={14} /> 成員代墊
              </button>
            </div>
          )}

          <div className="props">
            {isAdvance ? (
              <>
                <span className="prop-label">代墊者</span>
                <select value={paidBy} disabled={repaid} onChange={(e) => setPaidBy(e.target.value)}>
                  <option value="">選擇成員</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.display_name}
                      {m.id === meId ? '（我）' : ''}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <>
                <span className="prop-label">{kind === 'income' ? '存入帳戶' : '付款帳戶'}</span>
                <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                  {activeAccounts.length === 0 && <option value="">尚未建立帳戶</option>}
                  {activeAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
          {isAdvance && (
            <p className={`advance-note ${repaid ? 'done' : ''}`}>
              {repaid ? (
                <>
                  <CheckCircle2 size={14} /> 夜城已於 {repaidOn ?? '—'} 轉帳還款，金額與代墊者不能再修改。
                </>
              ) : (
                <>這筆不會從夜城帳戶扣款，會記在「代墊與還款」，等夜城轉帳還給代墊者。</>
              )}
            </p>
          )}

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
              {projectNames.map((p) => (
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
          <MdPreview text={note} />
        </fieldset>
        <ReceiptsField
          txnId={txnId}
          paths={files}
          onChange={setFiles}
          onUploaded={(p) => setUploaded((u) => [...u, p])}
          readOnly={readOnly}
          onError={setError}
        />
        {readOnly && <p className="muted">這筆由 {creator} 登記，只有本人或管理員可以修改。</p>}
        {error && <p className="error">{error}</p>}
        {txn.id && <RecordHistory recordId={txn.id} ctx={{ accounts, members }} />}
      </form>
    </Drawer>
  )
}
