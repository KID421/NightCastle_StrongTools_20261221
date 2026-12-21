import { Fragment, useCallback, useEffect, useState } from 'react'
import { FileText, RotateCcw } from 'lucide-react'
import { supabase, type Account, type Invoice, type RefundMethod, type Registration } from '../../lib/supabase'
import { ecpayAdmin, invoiceLabel, payInfoRows, refundMethods } from '../../lib/registration'
import { useRealtime } from '../../lib/realtime'
import { twd } from '../../lib/date'
import { useUI } from '../../lib/ui'

type InvoiceMode = 'auto' | 'void' | 'allowance' | 'none'

const fmt = (iso: string) => new Date(iso).toLocaleString('zh-TW', { hour12: false })

const invoiceStatus: Record<Invoice['status'], { label: string; tone: string }> = {
  pending: { label: '開立中', tone: 'info' },
  issued: { label: '已開立', tone: 'pos' },
  failed: { label: '開立失敗', tone: 'neg' },
  void: { label: '已作廢', tone: 'muted' },
}

/** 報名詳情裡的「付款／發票／退費」區塊 */
export default function RegPayment({
  reg,
  accounts,
  isAdmin,
  onChanged,
}: {
  reg: Registration
  accounts: Account[]
  isAdmin: boolean
  onChanged: () => void
}) {
  const { toast, confirm } = useUI()
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [busy, setBusy] = useState(false)
  const isCard = String(reg.payment?.PaymentType ?? '').startsWith('Credit')
  const [form, setForm] = useState<{
    method: RefundMethod
    amount: string
    note: string
    account: string
    bank: string
    done: boolean
    invoice: InvoiceMode
  } | null>(null)

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('invoices')
      .select('*')
      .eq('registration_id', reg.id)
      .order('created_at', { ascending: false })
    setInvoices((data as Invoice[]) ?? [])
  }, [reg.id])
  useEffect(() => {
    void load()
  }, [load])
  useRealtime('invoices', load)

  const current = invoices.find((i) => i.status === 'issued') ?? invoices[0]

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const issue = () =>
    run(async () => {
      const res = await ecpayAdmin<{ error?: string; skipped?: string; invoice?: Invoice }>('invoice_issue', {
        id: reg.id,
      })
      if (res.error) throw new Error(res.error)
      toast(res.skipped ?? `已開立發票 ${res.invoice?.invoice_no ?? ''}`)
      void load()
    })

  const invoiceRefund = (mode: InvoiceMode) =>
    run(async () => {
      const amount = reg.refund_amount ?? reg.amount
      const ok = await confirm({
        title: mode === 'void' ? '作廢這張發票？' : `折讓 ${twd(amount)}？`,
        body: mode === 'void' ? '作廢後無法復原。' : '會開立折讓單，發票剩餘金額會減少。',
        danger: true,
        okLabel: mode === 'void' ? '作廢' : '折讓',
      })
      if (!ok) return
      const res = await ecpayAdmin<{ invoice: { skipped?: string; voided?: string } }>('invoice_refund', {
        id: reg.id,
        amount,
        invoice: mode,
      })
      toast(res.invoice.skipped ?? (res.invoice.voided ? '發票已作廢' : '已開立折讓單'))
      void load()
    })

  const submitRefund = () =>
    run(async () => {
      if (!form) return
      const amount = Number(form.amount)
      if (!Number.isInteger(amount) || amount < (form.method === 'card' ? 1 : 0) || amount > reg.amount)
        throw new Error(`退費金額要在 ${form.method === 'card' ? 1 : 0} 到 ${reg.amount} 之間`)
      const ok = await confirm({
        title: `退費 ${twd(amount)} 給 ${reg.name}？`,
        body:
          form.method === 'card'
            ? '會直接向綠界申請信用卡刷退，款項退回對方的信用卡。'
            : form.done
              ? '會標記已退款，並在記帳記一筆「報名退費」支出。'
              : '會先記為「待匯回」，名額會釋出。匯款後再按「已匯回」才會記入支出。',
        danger: true,
        okLabel: '確認退費',
      })
      if (!ok) return
      let invoiceNote = ''
      if (form.method === 'card') {
        const res = await ecpayAdmin<{ invoice?: { error?: string; voided?: string; allowance?: unknown } }>('refund', {
          id: reg.id,
          amount,
          note: form.note || null,
          account: form.account || null,
          invoice: form.invoice,
        })
        if (res.invoice?.error) invoiceNote = `，但發票處理失敗：${res.invoice.error}`
        else if (res.invoice?.voided) invoiceNote = '，發票已作廢'
        else if (res.invoice?.allowance) invoiceNote = '，已開立折讓單'
      } else {
        const { error } = await supabase.rpc('refund_registration', {
          p_id: reg.id,
          p_amount: amount,
          p_note: form.note || null,
          p_account: form.account || null,
          p_method: form.method,
          p_done: form.done,
          p_bank: form.bank || null,
        })
        if (error) throw new Error(error.message)
        if (current?.status === 'issued' && form.invoice !== 'none' && amount > 0) {
          try {
            const res = await ecpayAdmin<{ invoice: { voided?: string; allowance?: unknown } }>('invoice_refund', {
              id: reg.id,
              amount,
              invoice: form.invoice,
            })
            invoiceNote = res.invoice.voided ? '，發票已作廢' : res.invoice.allowance ? '，已開立折讓單' : ''
          } catch (e) {
            invoiceNote = `，但發票處理失敗：${(e as Error).message}`
          }
        }
      }
      toast(
        (form.method === 'card'
          ? `已刷退 ${twd(amount)}`
          : form.done
            ? `已登記退費 ${twd(amount)}`
            : `已記為待匯回 ${twd(amount)}`) + invoiceNote,
        invoiceNote.includes('失敗') ? 'error' : undefined,
      )
      setForm(null)
      onChanged()
      void load()
    })

  const complete = () =>
    run(async () => {
      const ok = await confirm({
        title: `已匯回 ${twd(reg.refund_amount ?? 0)} 給 ${reg.name}？`,
        body: '會標記退費完成，並在記帳記一筆「報名退費」支出。',
        okLabel: '已匯回',
      })
      if (!ok) return
      const { error } = await supabase.rpc('complete_refund', { p_id: reg.id, p_account: null })
      if (error) throw new Error(error.message)
      toast('退費完成，已記入支出')
      onChanged()
    })

  const payRows = reg.status === 'pending' && reg.pay_info ? payInfoRows(reg.pay_info) : []
  const showInvoice = reg.amount > 0 && (reg.status === 'paid' || reg.status === 'refunded' || reg.invoice)

  return (
    <div className="reg-pay">
      {payRows.length > 0 && (
        <section>
          <h4>繳費資訊</h4>
          <dl className="kv">
            {payRows.map(([k, v]) => (
              <Fragment key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </Fragment>
            ))}
          </dl>
        </section>
      )}

      {showInvoice && (
        <section>
          <h4>
            <FileText size={14} /> 電子發票
          </h4>
          <dl className="kv">
            <dt>開立方式</dt>
            <dd>{invoiceLabel(current?.buyer ?? reg.invoice)}</dd>
            {current && (
              <>
                <dt>狀態</dt>
                <dd>
                  <span className={`tag ${invoiceStatus[current.status].tone}`}>
                    {invoiceStatus[current.status].label}
                  </span>
                  {current.stage && <small className="muted"> 測試環境</small>}
                </dd>
                {current.invoice_no && (
                  <>
                    <dt>發票號碼</dt>
                    <dd>
                      <code>{current.invoice_no}</code>
                      {current.random_number && <small className="muted"> 隨機碼 {current.random_number}</small>}
                      {current.invoice_date && <small className="muted">・{fmt(current.invoice_date)}</small>}
                    </dd>
                  </>
                )}
                {current.allowance_total > 0 && (
                  <>
                    <dt>折讓</dt>
                    <dd>
                      {twd(current.allowance_total)}（剩 {twd(current.amount - current.allowance_total)}）
                    </dd>
                  </>
                )}
                {current.status === 'failed' && current.error && (
                  <>
                    <dt>原因</dt>
                    <dd className="neg">{current.error}</dd>
                  </>
                )}
              </>
            )}
            {!current && reg.status === 'paid' && (
              <>
                <dt>狀態</dt>
                <dd className="muted">尚未開立</dd>
              </>
            )}
          </dl>
          {isAdmin && (
            <div className="row-left wrap">
              {reg.status === 'paid' && (!current || current.status === 'failed') && (
                <button className="ghost small" disabled={busy} onClick={issue}>
                  {current ? '重新開立' : '開立發票'}
                </button>
              )}
              {reg.status === 'refunded' && current?.status === 'issued' && (
                <>
                  {current.allowance_total === 0 && (
                    <button className="ghost small danger" disabled={busy} onClick={() => invoiceRefund('void')}>
                      作廢發票
                    </button>
                  )}
                  <button className="ghost small" disabled={busy} onClick={() => invoiceRefund('allowance')}>
                    開折讓單
                  </button>
                </>
              )}
            </div>
          )}
        </section>
      )}

      {(reg.refunded_at || reg.refund_status) && (
        <section>
          <h4>
            <RotateCcw size={14} /> 退費
          </h4>
          <dl className="kv">
            <dt>金額</dt>
            <dd>{twd(reg.refund_amount ?? 0)}</dd>
            <dt>方式</dt>
            <dd>{reg.refund_method ? refundMethods[reg.refund_method] : '—'}</dd>
            <dt>狀態</dt>
            <dd>
              {reg.refund_status === 'pending' ? (
                <span className="tag warn">待匯回</span>
              ) : (
                <span className="tag pos">已退款</span>
              )}
              {reg.refund_done_at && <small className="muted"> {fmt(reg.refund_done_at)}</small>}
            </dd>
            {reg.refund_bank && (
              <>
                <dt>匯回帳戶</dt>
                <dd>{reg.refund_bank}</dd>
              </>
            )}
            {reg.refund_note && (
              <>
                <dt>原因</dt>
                <dd>{reg.refund_note}</dd>
              </>
            )}
            {reg.refunded_at && (
              <>
                <dt>登記時間</dt>
                <dd>{fmt(reg.refunded_at)}</dd>
              </>
            )}
          </dl>
          {isAdmin && reg.refund_status === 'pending' && (
            <div className="row-left">
              <button className="small" disabled={busy} onClick={complete}>
                已匯回
              </button>
            </div>
          )}
        </section>
      )}

      {isAdmin && reg.status === 'paid' && !form && (
        <div className="row-left">
          <button
            className="ghost small danger"
            onClick={() =>
              setForm({
                method: isCard ? 'card' : 'transfer',
                amount: String(reg.amount),
                note: '',
                account: '',
                bank: '',
                done: false,
                invoice: 'auto',
              })
            }
          >
            退費
          </button>
        </div>
      )}

      {form && (
        <div className="refund-box">
          <strong>退費</strong>
          <p className="muted small-text">
            {reg.payment?.PaymentType ? `原付款方式：${reg.payment.PaymentType}。` : ''}
            {form.method === 'card'
              ? '信用卡會直接向綠界申請刷退，款項退回原卡。'
              : 'ATM、超商付款沒辦法原路退回，請自行匯款給對方，這裡記錄退了多少與處理狀態。'}
          </p>
          <div className="props">
            <span className="prop-label">退費方式</span>
            <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as RefundMethod })}>
              {isCard && <option value="card">綠界刷退（退回信用卡）</option>}
              <option value="transfer">轉帳匯回</option>
              <option value="cash">現金</option>
              <option value="other">其他（已在綠界後台處理等）</option>
            </select>
            <span className="prop-label">退費金額</span>
            <input
              inputMode="numeric"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/[^\d]/g, '') })}
            />
            <span className="prop-label">原因</span>
            <input
              placeholder="例：活動 14 天前取消，全額退費"
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
            />
            {form.method === 'transfer' && (
              <>
                <span className="prop-label">對方帳戶</span>
                <input
                  placeholder="例：822 中國信託 1234-5678-9012"
                  value={form.bank}
                  onChange={(e) => setForm({ ...form, bank: e.target.value })}
                />
              </>
            )}
            <span className="prop-label">支出帳戶</span>
            <select value={form.account} onChange={(e) => setForm({ ...form, account: e.target.value })}>
              <option value="">跟報名收入同一個帳戶</option>
              {accounts
                .filter((a) => !a.archived)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
            {current?.status === 'issued' && (
              <>
                <span className="prop-label">發票</span>
                <select
                  value={form.invoice}
                  onChange={(e) => setForm({ ...form, invoice: e.target.value as InvoiceMode })}
                >
                  <option value="auto">自動（全額且在當期就作廢，否則開折讓單）</option>
                  <option value="void">作廢發票</option>
                  <option value="allowance">開折讓單</option>
                  <option value="none">先不處理</option>
                </select>
              </>
            )}
          </div>
          {form.method !== 'card' && (
            <label className="check">
              <input
                type="checkbox"
                checked={form.done}
                onChange={(e) => setForm({ ...form, done: e.target.checked })}
              />
              已經把錢退給對方了（沒勾的話先記為「待匯回」）
            </label>
          )}
          <div className="row-left">
            <button className="danger-solid" disabled={busy} onClick={submitRefund}>
              {form.method === 'card' ? '向綠界申請刷退' : '確認退費'}
            </button>
            <button className="ghost" onClick={() => setForm(null)}>
              取消
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
