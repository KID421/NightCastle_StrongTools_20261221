import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { CalendarDays, CheckCircle2, Clock, MapPin, Moon, UserCheck } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { colorHex } from '../../lib/colors'
import { projectDates } from '../../lib/projects'
import { goToPayment, regStatuses, ticketUrl } from '../../lib/registration'
import { twd } from '../../lib/date'
import { useAuth } from '../../auth/AuthProvider'

interface TicketData {
  name: string
  ticket: string
  amount: number
  status: keyof typeof regStatuses
  paid_at: string | null
  checked_in_at: string | null
  event: string
  slug: string | null
  starts_on: string | null
  ends_on: string | null
  location: string | null
  color: string
}

export default function PublicTicket() {
  const { token = '' } = useParams()
  const { profile } = useAuth()
  const [t, setT] = useState<TicketData | null>(null)
  const [missing, setMissing] = useState(false)
  const [qr, setQr] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [checkMsg, setCheckMsg] = useState<string | null>(null)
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
    if (t?.status !== 'pending') return
    let n = 0
    const id = setInterval(() => {
      if (++n > 20) return clearInterval(id)
      void load()
    }, 3000)
    return () => clearInterval(id)
  }, [t?.status, load])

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

  const st = regStatuses[t.status]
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
        <span className="brand-mark">
          <Moon size={14} />
        </span>
        夜城活動票券
      </header>

      <div className="ticket-card">
        <div className="ticket-head">
          <span className={`tag ${st.tone}`}>{st.label}</span>
          <h1>{t.event}</h1>
          <div className="project-meta">
            <span>
              <CalendarDays size={14} /> {projectDates(t)}
            </span>
            {t.location && (
              <span>
                <MapPin size={14} /> {t.location}
              </span>
            )}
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
            <dd>{t.amount ? twd(t.amount) : '免費'}</dd>
          </dl>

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

          {t.status === 'pending' && (
            <div className="ticket-pending">
              <p>
                <Clock size={16} /> 還沒收到付款。如果剛付完款，請稍等幾秒，這頁會自動更新。
              </p>
              <button className="public-submit" onClick={pay} disabled={busy}>
                {busy ? '前往付款…' : `前往付款 ${twd(t.amount)}`}
              </button>
            </div>
          )}
          {t.status === 'expired' && (
            <div className="ticket-pending">
              <p>保留的名額已超過 30 分鐘沒有付款，請重新報名。</p>
              {t.slug && (
                <Link className="public-submit as-button" to={`/e/${t.slug}`}>
                  重新報名
                </Link>
              )}
            </div>
          )}
          {error && <p className="error">{error}</p>}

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
