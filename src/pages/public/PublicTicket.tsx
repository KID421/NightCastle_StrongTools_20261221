import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { CalendarDays, CheckCircle2, Clock, Ticket, UserCheck } from 'lucide-react'
import { isStaff, supabase, type InvoiceInfo } from '../../lib/supabase'
import { colorHex } from '../../lib/colors'
import { projectDates } from '../../lib/projects'
import {
  goToPayment,
  invoiceError,
  invoiceLabel,
  ticketBadge,
  ticketUrl,
  type TicketData,
} from '../../lib/registration'
import { deviceTickets, saveDeviceTicket } from '../../lib/myRegs'
import PayInfoList from '../../components/PayInfoList'
import TransferPay from '../../components/TransferPay'
import InvoiceFields from '../../components/InvoiceFields'
import { twd } from '../../lib/date'
import { useAuth } from '../../auth/AuthProvider'
import EventPlace from '../../components/EventPlace'
import RegInfo from '../../components/RegInfo'

export default function PublicTicket() {
  const { token = '' } = useParams()
  const { session, profile } = useAuth()
  const [saved, setSaved] = useState(() => deviceTickets().includes(token))
  const [t, setT] = useState<TicketData | null>(null)
  const [missing, setMissing] = useState(false)
  const [qr, setQr] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [checkMsg, setCheckMsg] = useState<string | null>(null)
  const [editInv, setEditInv] = useState<InvoiceInfo | null>(null)
  const isMember = profile && profile.role !== 'pending'

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('registration_ticket', { p_token: token })
    if (error || !data) return setMissing(true)
    setT(data as TicketData)
  }, [token])

  useEffect(() => {
    void load()
  }, [load])

  // 剛從綠界回來時，付款通知可能晚幾秒到：待付款狀態下每 3 秒更新一次，最多 1 分鐘
  useEffect(() => {
    if (t?.status !== 'pending' || t.transfer) return
    let n = 0
    const id = setInterval(() => {
      if (++n > 20) return clearInterval(id)
      void load()
    }, 3000)
    return () => clearInterval(id)
  }, [t?.status, t?.transfer, load])

  useEffect(() => {
    if (t && (t.status === 'paid' || t.status === 'free')) {
      QRCode.toDataURL(ticketUrl(token), { margin: 1, width: 480, errorCorrectionLevel: 'M' }).then(setQr)
    }
  }, [t, token])

  if (missing) {
    return (
      <div className="public-shell">
        <div className="center-card">
          <h1>找不到這張票</h1>
          <p className="muted">請確認網址是否完整。</p>
        </div>
      </div>
    )
  }
  if (!t) return <div className="public-shell" />

  const st = ticketBadge(t)
  const hasPayInfo = t.status === 'pending' && Boolean(t.pay_info)
  const canEditInvoice =
    t.amount > 0 && t.invoice_enabled !== false && (t.status === 'pending' || t.status === 'waitlist')
  const saveInvoice = async () => {
    if (!editInv) return
    const err = invoiceError(editInv)
    if (err) return setError(err)
    const { error } = await supabase.rpc('set_registration_invoice', { p_token: token, p_invoice: editInv })
    if (error) return setError(error.message)
    setError(null)
    setEditInv(null)
    void load()
  }
  const valid = t.status === 'paid' || t.status === 'free'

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

  // 登入時存到帳號，沒登入時存在這台裝置
  const keep = async () => {
    setError(null)
    if (session) {
      const { error } = await supabase.rpc('claim_registration', { p_token: token })
      if (error) return setError(error.message)
    } else saveDeviceTicket(token)
    setSaved(true)
  }

  const checkIn = async () => {
    const { data, error } = await supabase.rpc('check_in', { p_token: token })
    if (error) return setCheckMsg(error.message)
    const r = data as { already: boolean; name: string }
    setCheckMsg(r.already ? `${r.name} 之前已經報到過了` : `${r.name} 報到完成`)
    void load()
  }

  return (
    <div className="public-shell" style={{ ['--pc' as string]: colorHex(t.color) }}>
      <header className="public-brand">
        <img className="brand-mark" src="./icons/logo-64.png" alt="" />
        夜城活動票券
        <Link to="/my" className="public-brand-link">
          <Ticket size={15} /> 我的報名
        </Link>
      </header>

      <div className="ticket-card">
        <div className="ticket-head">
          <span className={`tag ${st.tone}`}>{st.label}</span>
          <h1>{t.event}</h1>
          <div className="project-meta">
            <span>
              <CalendarDays size={14} /> {projectDates(t)}
            </span>
            <EventPlace location={t.location} url={t.location_url} size={14} />
          </div>
        </div>

        <div className="ticket-cut" />

        <div className="ticket-body">
          <dl>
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
                      {t.invoice.allowance > 0 && (
                        <small className="muted">（已折讓 {twd(t.invoice.allowance)}）</small>
                      )}
                      <br />
                      <small className="muted">{invoiceLabel(t.invoice_info)}</small>
                    </>
                  ) : (
                    <>
                      {invoiceLabel(t.invoice_info)}
                      {(t.status === 'pending' || t.status === 'waitlist') && (
                        <small className="muted">・付款後開立</small>
                      )}
                      {canEditInvoice && !editInv && (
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
            <div className="ticket-pending">
              <p>
                <Clock size={16} /> 你在候補名單第 {t.waitlist_position ?? '?'} 位。有名額時主辦會聯絡你，
                這頁也會出現付款按鈕。請保留這個網址。
              </p>
            </div>
          )}

          {valid && (
            <>
              {t.checked_in_at ? (
                <p className="ticket-done">
                  <CheckCircle2 size={18} /> 已於{' '}
                  {new Date(t.checked_in_at).toLocaleString('zh-TW', {
                    hour12: false,
                    month: 'numeric',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  完成報到
                </p>
              ) : (
                qr && <img className="ticket-qr" src={qr} alt="報到用 QR Code" />
              )}
              <p className="muted small-text center">活動當天出示這個 QR Code 報到。建議把這頁加入書籤或截圖保存。</p>
            </>
          )}

          {hasPayInfo && (
            <div className="ticket-pending pay-info">
              <p>
                <Clock size={16} /> 請在期限內完成繳費，入帳後這頁會自動變成票券（可能需要幾分鐘）。
              </p>
              <PayInfoList info={t.pay_info!} />
            </div>
          )}

          {t.status === 'pending' && t.transfer && (
            <TransferPay token={token} amount={t.amount} transfer={t.transfer} payBefore={t.pay_before} onDone={load} />
          )}

          {t.status === 'pending' && !hasPayInfo && !t.transfer && (
            <div className="ticket-pending">
              <p>
                <Clock size={16} />{' '}
                {t.promoted ? '你已從候補名單遞補成功！' : '還沒收到付款。如果剛付完款，請稍等幾秒，這頁會自動更新。'}
                {t.pay_before &&
                  ` 請在 ${new Date(t.pay_before).toLocaleString('zh-TW', {
                    month: 'numeric',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                  })} 前完成付款。`}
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
              {t.slug && (
                <Link className="public-submit as-button" to={`/e/${t.slug}`}>
                  重新報名
                </Link>
              )}
            </div>
          )}
          {t.status === 'expired' && t.transfer && (
            <TransferPay token={token} amount={t.amount} transfer={t.transfer} onDone={load} />
          )}
          {error && <p className="error">{error}</p>}
          {(valid || t.status === 'pending' || t.status === 'waitlist') && (
            <RegInfo notice={t.notice} answers={t.answers} />
          )}
          {t.event_page && t.slug && t.status !== 'expired' && (
            <p className="center small-text">
              <Link to={`/e/${t.slug}`} className="link">
                查看活動報名頁
              </Link>
            </p>
          )}
          {t.refund_policy && (valid || t.status === 'pending' || t.status === 'waitlist') && (
            <details className="refund-policy small">
              <summary>退費規定</summary>
              <p>{t.refund_policy}</p>
            </details>
          )}

          {/* 夥伴常從名單打開別人的票，不顯示，避免誤加到自己的帳號 */}
          {!isStaff(profile?.role) && (
            <p className="center small-text">
              {saved ? (
                <span className="muted">
                  可以在 <Link to="/my" className="link">我的報名</Link> 找到這張票
                </span>
              ) : (
                <button type="button" className="link-button small-text" onClick={keep}>
                  加到我的報名
                </button>
              )}
            </p>
          )}

          {isMember && valid && (
            <div className="ticket-staff">
              <button onClick={checkIn} disabled={Boolean(t.checked_in_at)}>
                <UserCheck size={16} /> {t.checked_in_at ? '已報到' : '工作人員：辦理報到'}
              </button>
              {checkMsg && <p className="small-text">{checkMsg}</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
