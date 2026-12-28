import { useState, type FormEvent } from 'react'
import { Clock } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { TicketData } from '../lib/registration'
import { twd } from '../lib/date'

/** 報名卡片裡的銀行轉帳區塊：顯示匯款帳戶，讓報名者回報帳號末 5 碼 */
export default function TransferPay({
  token,
  amount,
  transfer,
  payBefore,
  onDone,
}: {
  token: string
  amount: number
  transfer: NonNullable<TicketData['transfer']>
  payBefore?: string | null
  onDone: () => Promise<void>
}) {
  const [last5, setLast5] = useState(transfer.last5 ?? '')
  const [editing, setEditing] = useState(!transfer.reported_at)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!/^\d{5}$/.test(last5)) return setError('請填寫匯款帳號的末 5 碼數字')
    setBusy(true)
    setError(null)
    const { error } = await supabase.rpc('report_transfer', { p_token: token, p_last5: last5 })
    setBusy(false)
    if (error) return setError(error.message)
    setEditing(false)
    await onDone()
  }

  return (
    <div className="ticket-pending pay-info">
      <p>
        <Clock size={16} />{' '}
        {transfer.reported_at
          ? '已收到你的匯款回報，主辦確認款項入帳後，這裡會出現入場 QR Code。確認前還不算報名成功。'
          : `請匯款 ${twd(amount)}，再填寫你的帳號末 5 碼。主辦確認收到款項後，才算報名成功。`}
      </p>
      {!transfer.reported_at && payBefore && (
        <p>
          請在{' '}
          {new Date(payBefore).toLocaleString('zh-TW', {
            month: 'numeric',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          })}{' '}
          前完成匯款並回報，逾時名額會釋出。
        </p>
      )}
      <dl>
        <dt>匯款金額</dt>
        <dd>
          <strong>{twd(amount)}</strong>
        </dd>
        <dt>匯款帳戶</dt>
        <dd className="pre">{transfer.info ?? '請聯絡主辦單位'}</dd>
        {transfer.reported_at && !editing && (
          <>
            <dt>你的末 5 碼</dt>
            <dd>
              {transfer.last5}{' '}
              <button type="button" className="link-button small-text" onClick={() => setEditing(true)}>
                修改
              </button>
            </dd>
          </>
        )}
      </dl>
      {editing && (
        <form className="transfer-form" onSubmit={submit}>
          <input
            inputMode="numeric"
            maxLength={5}
            aria-label="你的帳號末 5 碼"
            placeholder="你的帳號末 5 碼"
            value={last5}
            onChange={(e) => setLast5(e.target.value.replace(/\D/g, ''))}
          />
          <button disabled={busy}>{busy ? '送出中…' : '我已匯款'}</button>
        </form>
      )}
      {error && <span className="error">{error}</span>}
    </div>
  )
}
