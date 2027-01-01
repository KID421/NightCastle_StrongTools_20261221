import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import { ArrowLeft, CalendarDays, CheckCircle2, Clock } from 'lucide-react'
import { supabase, type InvoiceInfo } from '../lib/supabase'
import { colorHex } from '../lib/colors'
import { twd, ymd } from '../lib/date'
import { eventWhen } from '../lib/projects'
import { goToPayment, invoiceError, invoiceLabel, ticketBadge, ticketUrl, type TicketData } from '../lib/registration'
import EventPhotos from './EventPhotos'
import MealOrder from './MealOrder'
import EventPlace from './EventPlace'
import InvoiceFields from './InvoiceFields'
import PayInfoList from './PayInfoList'
import RegInfo from './RegInfo'
import TransferPay from './TransferPay'
import MentionText from './MentionText'

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

/** 一筆報名的所有內容：狀態、付款、入場 QR Code、重要資訊、發票與退費規定。「我的報名」和票券連結共用 */
export default function RegCard({
  token,
  t,
  onChange,
  children,
}: {
  token: string
  t: TicketData
  onChange: () => Promise<void>
  /** 放在卡片最下面，例如加到帳號、辦理報到 */
  children?: ReactNode
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editInv, setEditInv] = useState<InvoiceInfo | null>(null)

  const st = ticketBadge(t)
  const today = ymd(new Date())
  const isToday = Boolean(t.starts_on && t.starts_on <= today && today <= (t.ends_on ?? t.starts_on))
  const valid = t.status === 'paid' || t.status === 'free'
  const waiting = t.status === 'pending' || t.status === 'waitlist'

  const pay = async () => {
    setBusy(true)
    setError(null)
    try {
      await goToPayment(token)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  const saveInvoice = async () => {
    if (!editInv) return
    const err = invoiceError(editInv)
    if (err) return setError(err)
    const { error } = await supabase.rpc('set_registration_invoice', { p_token: token, p_invoice: editInv })
    if (error) return setError(error.message)
    setError(null)
    setEditInv(null)
    await onChange()
  }

  return (
    <article className="panel my-reg" style={{ '--pc': colorHex(t.color) } as CSSProperties}>
      <div className="my-reg-top">
        <span className={`tag ${st.tone}`}>{st.label}</span>
        {isToday && <span className="tag accent">今天</span>}
      </div>
      <h2>{t.event}</h2>
      <div className="project-meta">
        <span>
          <CalendarDays size={14} /> {eventWhen(t)}
        </span>
        <EventPlace location={t.location} url={t.location_url} size={14} />
      </div>

      <dl className="my-reg-facts">
        <dt>報名者</dt>
        <dd>{t.name}</dd>
        <dt>票種</dt>
        <dd>{t.ticket}</dd>
        <dt>金額</dt>
        <dd>
          {t.amount ? twd(t.amount) : '免費'}
          {t.discount ? <small className="muted">（已折抵 {twd(t.discount)}）</small> : null}
        </dd>
        {t.refunded_at && (
          <>
            <dt>退費</dt>
            <dd>
              {twd(t.refund_amount ?? 0)}（{new Date(t.refunded_at).toLocaleDateString('zh-TW')}）
              {t.refund_status === 'pending' && <small className="muted"> 主辦單位處理中，匯款後會更新</small>}
            </dd>
          </>
        )}
        {t.amount > 0 && (t.invoice || t.invoice_enabled !== false) && (
          <>
            <dt>發票</dt>
            <dd>
              {t.invoice ? (
                <>
                  <code>{t.invoice.no}</code>
                  {t.invoice.status === 'void' && <small className="muted">（已作廢）</small>}
                  {t.invoice.allowance > 0 && <small className="muted">（已折讓 {twd(t.invoice.allowance)}）</small>}
                  <br />
                  <small className="muted">{invoiceLabel(t.invoice_info)}</small>
                </>
              ) : (
                <>
                  {invoiceLabel(t.invoice_info)}
                  {waiting && <small className="muted">・付款後開立</small>}
                  {waiting && !editInv && (
                    <button
                      type="button"
                      className="link-button small-text"
                      onClick={() => setEditInv(t.invoice_info ?? { type: 'member' })}
                    >
                      修改
                    </button>
                  )}
                </>
              )}
            </dd>
          </>
        )}
      </dl>

      {editInv && (
        <div className="ticket-invoice-edit">
          <InvoiceFields value={editInv} onChange={setEditInv} />
          <div className="row-left">
            <button onClick={saveInvoice}>儲存發票資訊</button>
            <button className="ghost" onClick={() => setEditInv(null)}>
              取消
            </button>
          </div>
        </div>
      )}

      {t.status === 'waitlist' && (
        <p className="my-reg-note">
          <Clock size={15} /> 候補第 {t.waitlist_position ?? '?'} 位。有名額時主辦會聯絡你，這裡也會出現付款方式。
        </p>
      )}

      {t.status === 'pending' && t.transfer && (
        <TransferPay token={token} amount={t.amount} transfer={t.transfer} payBefore={t.pay_before} onDone={onChange} />
      )}
      {t.status === 'pending' && !t.transfer && t.pay_info && (
        <div className="ticket-pending pay-info">
          <p>
            <Clock size={16} /> 請在期限內完成繳費，入帳後這裡會出現入場 QR Code（可能需要幾分鐘）。
          </p>
          <PayInfoList info={t.pay_info} />
        </div>
      )}
      {t.status === 'pending' && !t.transfer && !t.pay_info && (
        <div className="ticket-pending">
          <p>
            <Clock size={16} />{' '}
            {t.promoted ? '你已從候補名單遞補成功！' : '還沒收到付款。如果剛付完款，請稍等幾秒，這裡會自動更新。'}
            {t.pay_before && ` 請在 ${fmt(t.pay_before)} 前完成付款，逾時名額會釋出。`}
          </p>
          <button className="public-submit" onClick={pay} disabled={busy}>
            {busy ? '前往付款…' : `前往付款 ${twd(t.amount)}`}
          </button>
        </div>
      )}

      {t.status === 'expired' && (
        <div className="ticket-pending">
          <p>
            {t.transfer
              ? '匯款期限已過，名額已釋出。如果你已經匯款，請在下方回報；還沒匯款請重新報名。'
              : t.promoted
                ? '遞補的付款期限已過，請聯絡主辦單位。'
                : '保留的名額已超過 30 分鐘沒有付款，請重新報名。'}
          </p>
          {t.event_page !== false && t.slug && (
            <Link className="public-submit as-button" to={`/e/${t.slug}`}>
              重新報名
            </Link>
          )}
        </div>
      )}
      {t.status === 'expired' && t.transfer && (
        <TransferPay token={token} amount={t.amount} transfer={t.transfer} onDone={onChange} />
      )}

      {t.checked_in_at && (
        <p className="my-reg-note pos">
          <CheckCircle2 size={15} /> 已於 {fmt(t.checked_in_at)} 完成報到
        </p>
      )}
      {valid && !t.checked_in_at && <EntryQr token={token} t={t} />}

      {error && <p className="error">{error}</p>}
      {valid && <MealOrder token={token} paid={t.status === 'paid' ? t.amount : 0} />}
      {(valid || waiting) && <RegInfo notice={t.notice} />}
      {(valid || waiting) && <EventPhotos photos={t.photos} />}
      {t.refund_policy && (valid || waiting) && (
        <details className="refund-policy small">
          <summary>退費規定</summary>
          <MentionText text={t.refund_policy} onTagClick={null} />
        </details>
      )}
      {children}
      {/* 逾時的報名上面已經有「重新報名」按鈕 */}
      {t.event_page && t.slug && t.status !== 'expired' && (
        <Link to={`/e/${t.slug}`} className="button-like my-reg-back">
          <ArrowLeft size={15} /> 回到活動報名頁
        </Link>
      )}
    </article>
  )
}

/** 入場 QR Code：直接顯示在卡片裡，點一下放大給工作人員掃 */
function EntryQr({ token, t }: { token: string; t: TicketData }) {
  const [qr, setQr] = useState('')
  const [open, setOpen] = useState(false)
  useEffect(() => {
    QRCode.toDataURL(ticketUrl(token), { margin: 1, width: 640, errorCorrectionLevel: 'M' }).then(setQr)
  }, [token])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  if (!qr) return null
  return (
    <>
      <button type="button" className="my-reg-qr" onClick={() => setOpen(true)} aria-label="放大入場 QR Code">
        <img src={qr} alt="入場 QR Code" />
      </button>
      <p className="muted small-text center">活動當天出示這個 QR Code 報到，點一下可以放大。會場收訊可能不好，建議先截圖。</p>
      {open && (
        <div className="modal-backdrop my-qr-backdrop" onClick={() => setOpen(false)}>
          <div
            className="modal my-qr"
            role="dialog"
            aria-modal="true"
            aria-label="入場 QR Code"
            onClick={(e) => e.stopPropagation()}
          >
            <strong>{t.event}</strong>
            <img src={qr} alt="入場 QR Code" />
            <div>
              <strong className="my-qr-name">{t.name}</strong>
              <span className="muted">{t.ticket}</span>
            </div>
            <p className="muted small-text">報到時請把螢幕調亮。</p>
            <button autoFocus onClick={() => setOpen(false)}>
              關閉
            </button>
          </div>
        </div>
      )}
    </>
  )
}
