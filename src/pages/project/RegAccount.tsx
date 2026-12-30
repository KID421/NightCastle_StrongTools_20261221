import { useState } from 'react'
import { supabase, type Account, type Registration } from '../../lib/supabase'
import { twd } from '../../lib/date'
import { useUI } from '../../lib/ui'

const needSql = '請管理員先執行 0085 的 SQL，才能選擇收入帳戶'

/** 已收款的報名：選了就改記帳裡這筆報名費的帳戶 */
export default function RegAccount({
  reg,
  current,
  accounts,
  onChanged,
}: {
  reg: Registration
  current: string | null
  accounts: Account[]
  onChanged: () => Promise<void> | void
}) {
  const { toast } = useUI()
  /** 儲存中先顯示新選的帳戶 */
  const [saving, setSaving] = useState<string | null>(null)

  const change = async (id: string) => {
    setSaving(id)
    const { error } = await supabase.rpc('set_registration_account', { p_id: reg.id, p_account: id })
    if (error) toast(error.code === 'PGRST202' ? needSql : error.message, 'error')
    else {
      toast(`${reg.name} 的報名費已改到「${accounts.find((a) => a.id === id)?.name}」`)
      await onChanged()
    }
    setSaving(null)
  }

  return (
    <select
      className="reg-account-select"
      aria-label={`${reg.name} 的收入帳戶`}
      title="收入帳戶"
      disabled={saving !== null}
      value={saving ?? current ?? ''}
      onChange={(e) => void change(e.target.value)}
    >
      {!current && (
        <option value="" disabled>
          未指定帳戶
        </option>
      )}
      {accounts
        .filter((a) => !a.archived || a.id === current)
        .map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
    </select>
  )
}

/** 確認收款：核對末 5 碼並選擇存進哪個帳戶 */
export function ConfirmTransfer({
  reg,
  accounts,
  defaultAccount,
  onClose,
  onDone,
}: {
  reg: Registration
  accounts: Account[]
  /** 活動設定的「收入存入」 */
  defaultAccount: string | null
  onClose: () => void
  onDone: () => void
}) {
  const { toast } = useUI()
  const usable = accounts.filter((a) => !a.archived)
  const preset = (usable.find((a) => a.id === defaultAccount) ?? usable[0])?.id ?? ''
  const [account, setAccount] = useState(preset)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true)
    const { error } = await supabase.rpc('confirm_transfer', {
      p_id: reg.id,
      // 用預設帳戶時不送，還沒執行 0085 也能確認收款
      ...(account && account !== preset ? { p_account: account } : {}),
    })
    setBusy(false)
    if (error) return toast(error.code === 'PGRST202' ? needSql : error.message, 'error')
    const name = usable.find((a) => a.id === account)?.name
    toast(`${reg.name} 報名成功，已記入${name ? `「${name}」` : '收入'}`)
    onDone()
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal confirm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-transfer-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h3 id="confirm-transfer-title">
          已收到 {reg.name} 的匯款 {twd(reg.amount)}？
        </h3>
        <p className="muted">
          {reg.transfer_last5 ? `對方回報的帳號末 5 碼是 ${reg.transfer_last5}。` : '對方還沒有回報末 5 碼。'}
          確認後報名成功，並在記帳記一筆報名費收入。
        </p>
        <div className="props">
          <label className="prop-label" htmlFor="confirm-account">
            收入帳戶
          </label>
          <select id="confirm-account" value={account} onChange={(e) => setAccount(e.target.value)}>
            {usable.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        <div className="modal-actions">
          <span style={{ flex: 1 }} />
          <button className="ghost" onClick={onClose}>
            取消
          </button>
          <button autoFocus disabled={busy} onClick={submit}>
            確認收款
          </button>
        </div>
      </div>
    </div>
  )
}
