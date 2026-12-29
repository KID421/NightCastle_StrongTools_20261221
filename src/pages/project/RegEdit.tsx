import { Fragment, useState, type FormEvent } from 'react'
import { Pencil } from 'lucide-react'
import { supabase, type RegQuestion, type Registration } from '../../lib/supabase'
import { twd } from '../../lib/date'
import { useUI } from '../../lib/ui'

/** 夥伴修改報名者的暱稱、單選題回答（例如酒水方案）與實收金額；記帳由資料庫一起更新 */
export default function RegEdit({
  reg,
  questions,
  onChanged,
}: {
  reg: Registration
  questions: RegQuestion[]
  onChanged: () => Promise<void> | void
}) {
  const { toast } = useUI()
  const [form, setForm] = useState<{ name: string; amount: string; answers: Record<string, string> } | null>(null)
  const [busy, setBusy] = useState(false)

  const choices = questions.filter((q) => q.type === 'select' && q.options?.length)

  if (!form)
    return (
      <button
        className="ghost small"
        onClick={() => setForm({ name: reg.name, amount: String(reg.amount), answers: {} })}
      >
        <Pencil size={14} /> 修改報名資料
      </button>
    )

  const done = reg.status === 'paid' || reg.status === 'free'
  const amountLocked =
    reg.status === 'cancelled' || reg.status === 'refunded'
      ? '已取消或已退款的報名不能改金額。'
      : reg.payment || (reg.status === 'pending' && reg.pay_via !== 'transfer')
        ? '線上付款的金額以綠界為準，不能修改；要退錢請用「退費」。'
        : null
  const amount = form.amount === '' ? null : Number(form.amount)
  const changed = amount !== null && amount !== reg.amount

  const hint =
    amountLocked ??
    (amount === null
      ? '不用收錢的人請填 0。'
      : !changed
        ? '填實際收到的錢，不用收錢的人填 0。'
        : done
          ? amount === 0
            ? `會改成免費，並刪除記帳裡這筆 ${twd(reg.amount)} 的報名費收入。`
            : reg.txn_id
              ? `記帳的報名費收入會一起改成 ${twd(amount)}。`
              : `會在記帳補一筆 ${twd(amount)} 的報名費收入。`
          : reg.status === 'waitlist'
            ? '遞補後會用這個金額收費。'
            : amount === 0
              ? '儲存後再按「確認報名」就完成，不會記帳。'
              : '儲存後再按「確認收款」，會用這個金額記帳。')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const name = form.name.trim()
    if (!name) return toast('請填寫暱稱', 'error')
    if (!amountLocked && amount === null) return toast('請填寫實收金額，不用收錢填 0', 'error')
    // 只送有改的題目，其他夥伴同時改的別題不會被蓋掉
    const answers = Object.fromEntries(
      Object.entries(form.answers).filter(([id, v]) => v !== (reg.answers?.[id] ?? '')),
    )
    const answersChanged = Object.keys(answers).length > 0
    setBusy(true)
    const { error } = await supabase.rpc('update_registration', {
      p_id: reg.id,
      p_name: name === reg.name ? null : name,
      p_amount: !amountLocked && changed ? amount : null,
      ...(answersChanged ? { p_answers: answers } : {}),
    })
    setBusy(false)
    if (error)
      return toast(
        error.code === 'PGRST202' ? `請管理員先執行 ${answersChanged ? '0082' : '0080'} 的 SQL，才能修改${answersChanged ? '方案' : '報名資料'}` : error.message,
        'error',
      )
    setForm(null)
    toast('報名資料已更新')
    await onChanged()
  }

  return (
    <form className="refund-box plain" onSubmit={submit}>
      <div className="props">
        <label className="prop-label" htmlFor="reg-name">
          暱稱
        </label>
        <input
          id="reg-name"
          autoFocus
          maxLength={50}
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
        {choices.map((q) => {
          const now = reg.answers?.[q.id] ?? ''
          return (
            <Fragment key={q.id}>
              <label className="prop-label" htmlFor={`reg-q-${q.id}`}>
                {q.label}
              </label>
              <select
                id={`reg-q-${q.id}`}
                value={form.answers[q.id] ?? now}
                onChange={(e) => setForm({ ...form, answers: { ...form.answers, [q.id]: e.target.value } })}
              >
                {(!q.required || !now) && <option value="">未填</option>}
                {now && !q.options!.includes(now) && <option value={now}>{now}（舊選項）</option>}
                {q.options!.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </Fragment>
          )
        })}
        <label className="prop-label" htmlFor="reg-amount">
          實收金額（元）
        </label>
        <input
          id="reg-amount"
          inputMode="numeric"
          maxLength={7}
          disabled={Boolean(amountLocked)}
          value={form.amount}
          onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/[^\d]/g, '') })}
        />
      </div>
      <p className="muted small-text">{hint}</p>
      <div className="row-left">
        <button type="submit" disabled={busy}>
          儲存
        </button>
        <button type="button" className="ghost" onClick={() => setForm(null)}>
          取消
        </button>
      </div>
    </form>
  )
}
