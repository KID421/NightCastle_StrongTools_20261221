import { useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { supabase, type Profile } from '../lib/supabase'
import { coinText } from '../lib/coins'
import { useUI } from '../lib/ui'
import Avatar from './Avatar'
import CoinHistory from './CoinHistory'

/** 管理員增減某位成員的夜幣，並查看明細 */
export default function CoinDialog({
  member,
  balance,
  onChanged,
  onClose,
}: {
  member: Profile
  balance: number
  onChanged: (balance: number) => void
  onClose: () => void
}) {
  const { toast } = useUI()
  const [mode, setMode] = useState<'give' | 'take'>('give')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [version, setVersion] = useState(0)

  const n = Number(amount)
  const tooMuch = mode === 'take' && n > balance
  const ok = Number.isInteger(n) && n > 0 && n <= 1_000_000 && !tooMuch

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!ok || saving) return
    setSaving(true)
    const { data, error } = await supabase.rpc('coin_adjust', {
      p_user: member.id,
      p_amount: mode === 'give' ? n : -n,
      p_note: note.trim() || null,
    })
    setSaving(false)
    if (error) return toast(error.message, 'error')
    toast(`已${mode === 'give' ? '發給' : '扣除'} ${member.display_name ?? '成員'} ${coinText(n)} 夜幣`)
    setAmount('')
    setNote('')
    setVersion((v) => v + 1)
    onChanged(data as number)
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form
        className="modal coin-dialog"
        role="dialog"
        aria-label="調整夜幣"
        onSubmit={submit}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
      >
        <div className="row-left">
          <Avatar profile={member} size={32} />
          <div className="coin-entry">
            <strong>{member.display_name ?? '未命名'}</strong>
            <small className="muted">目前 {coinText(balance)} 夜幣</small>
          </div>
          <button type="button" className="icon-btn" aria-label="關閉" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="seg wide">
          <button type="button" className={mode === 'give' ? 'on pos' : ''} onClick={() => setMode('give')}>
            發放
          </button>
          <button type="button" className={mode === 'take' ? 'on neg' : ''} onClick={() => setMode('take')}>
            扣除
          </button>
        </div>
        <input
          autoFocus
          inputMode="numeric"
          placeholder="數量"
          aria-label="數量"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 7))}
        />
        {tooMuch && <p className="error small-text">最多只能扣 {coinText(balance)} 夜幣</p>}
        <input
          placeholder="原因（選填，對方看得到）"
          aria-label="原因"
          maxLength={200}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <button disabled={!ok || saving}>{saving ? '處理中…' : mode === 'give' ? '發放夜幣' : '扣除夜幣'}</button>
        <h3>明細</h3>
        <div className="coin-history">
          <CoinHistory userId={member.id} refresh={version} />
        </div>
      </form>
    </div>
  )
}
