import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { CalendarDays, Clock, MapPin, Moon, Ticket } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { colorHex } from '../../lib/colors'
import { projectDates } from '../../lib/projects'
import { goToPayment } from '../../lib/registration'
import { twd } from '../../lib/date'

interface PublicTicket {
  id: string
  name: string
  price: number
  description: string | null
  remaining: number | null
}

interface PublicEventData {
  name: string
  starts_on: string | null
  ends_on: string | null
  location: string | null
  intro: string | null
  color: string
  deadline: string | null
  open: boolean
  tickets: PublicTicket[]
}

export default function PublicEvent() {
  const { slug = '' } = useParams()
  const navigate = useNavigate()
  const [ev, setEv] = useState<PublicEventData | null>(null)
  const [missing, setMissing] = useState(false)
  const [ticket, setTicket] = useState('')
  const [form, setForm] = useState({ name: '', email: '', phone: '', discord: '', note: '' })
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    supabase.rpc('public_event', { p_slug: slug }).then(({ data, error }) => {
      if (error || !data) return setMissing(true)
      const e = data as PublicEventData
      setEv(e)
      document.title = `${e.name}｜夜城活動報名`
      const first = e.tickets.find((t) => t.remaining !== 0)
      if (first) setTicket(first.id)
    })
  }, [slug])

  if (missing) {
    return (
      <div className="public-shell">
        <div className="center-card">
          <h1>找不到這個活動</h1>
          <p className="muted">報名可能還沒開放，或網址有誤。</p>
        </div>
      </div>
    )
  }
  if (!ev) return <div className="public-shell" />

  const chosen = ev.tickets.find((t) => t.id === ticket)
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!chosen) return setError('請選擇票種')
    if (!form.name.trim()) return setError('請填寫姓名')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) return setError('Email 格式不正確')
    if (!agree) return setError('請勾選同意個人資料使用說明')
    setBusy(true)
    const { data, error } = await supabase.rpc('register_event', {
      p_slug: slug,
      p_ticket: ticket,
      p_name: form.name,
      p_email: form.email,
      p_phone: form.phone || null,
      p_discord: form.discord || null,
      p_note: form.note || null,
    })
    if (error) {
      setBusy(false)
      return setError(error.message)
    }
    const r = data as { token: string; status: string }
    if (r.status === 'free') return navigate(`/r/${r.token}`)
    try {
      await goToPayment(r.token)
    } catch (err) {
      setBusy(false)
      setError((err as Error).message)
      navigate(`/r/${r.token}`)
    }
  }

  return (
    <div className="public-shell" style={{ ['--pc' as string]: colorHex(ev.color) }}>
      <header className="public-brand">
        <span className="brand-mark">
          <Moon size={14} />
        </span>
        夜城活動報名
      </header>

      <div className="public-hero">
        <h1>{ev.name}</h1>
        <div className="project-meta">
          <span>
            <CalendarDays size={15} /> {projectDates(ev)}
            {ev.starts_on && ` · ${ev.starts_on.slice(0, 4)}`}
          </span>
          {ev.location && (
            <span>
              <MapPin size={15} /> {ev.location}
            </span>
          )}
          {ev.deadline && (
            <span>
              <Clock size={15} /> 報名截止{' '}
              {new Date(ev.deadline).toLocaleString('zh-TW', {
                month: 'numeric',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              })}
            </span>
          )}
        </div>
      </div>

      <div className="public-body">
        {ev.intro && <div className="public-intro">{ev.intro}</div>}

        {!ev.open ? (
          <div className="panel public-closed">報名已截止，謝謝大家的支持！</div>
        ) : (
          <form className="panel public-form" onSubmit={submit}>
            <h3>
              <Ticket size={17} /> 選擇票種
            </h3>
            <div className="ticket-options">
              {ev.tickets.map((t) => {
                const soldOut = t.remaining === 0
                return (
                  <label
                    key={t.id}
                    className={`ticket-option ${ticket === t.id ? 'on' : ''} ${soldOut ? 'sold-out' : ''}`}
                  >
                    <input
                      type="radio"
                      name="ticket"
                      value={t.id}
                      disabled={soldOut}
                      checked={ticket === t.id}
                      onChange={() => setTicket(t.id)}
                    />
                    <div className="ticket-option-text">
                      <strong>{t.name}</strong>
                      {t.description && <small className="muted">{t.description}</small>}
                    </div>
                    <div className="ticket-option-price">
                      <strong>{t.price ? twd(t.price) : '免費'}</strong>
                      <small className={soldOut ? 'neg' : 'muted'}>
                        {soldOut ? '已額滿' : t.remaining != null ? `剩 ${t.remaining} 位` : ''}
                      </small>
                    </div>
                  </label>
                )
              })}
              {ev.tickets.length === 0 && <p className="muted">還沒有開放的票種。</p>}
            </div>

            <h3>報名資料</h3>
            <div className="public-fields">
              <label>
                <span>姓名 *</span>
                <input
                  value={form.name}
                  maxLength={50}
                  onChange={(e) => set('name', e.target.value)}
                  autoComplete="name"
                />
              </label>
              <label>
                <span>Email *</span>
                <input
                  type="email"
                  value={form.email}
                  maxLength={120}
                  onChange={(e) => set('email', e.target.value)}
                  autoComplete="email"
                />
              </label>
              <label>
                <span>手機</span>
                <input
                  type="tel"
                  value={form.phone}
                  maxLength={30}
                  onChange={(e) => set('phone', e.target.value)}
                  autoComplete="tel"
                />
              </label>
              <label>
                <span>Discord 名稱</span>
                <input value={form.discord} maxLength={60} onChange={(e) => set('discord', e.target.value)} />
              </label>
              <label className="full">
                <span>備註</span>
                <textarea
                  rows={3}
                  maxLength={500}
                  placeholder="飲食禁忌、想對主辦說的話…"
                  value={form.note}
                  onChange={(e) => set('note', e.target.value)}
                />
              </label>
            </div>
            <label className="check">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              我同意夜城使用以上資料聯絡活動相關事宜
            </label>
            {error && <p className="error">{error}</p>}
            <button type="submit" className="public-submit" disabled={busy || !chosen}>
              {busy ? '處理中…' : chosen?.price ? `前往付款 ${twd(chosen.price)}` : '送出報名'}
            </button>
            {chosen && chosen.price > 0 && (
              <p className="muted small-text center">
                付款由綠界科技處理，可用信用卡、網路 ATM、行動支付等方式。名額保留 30 分鐘。
              </p>
            )}
          </form>
        )}
      </div>
    </div>
  )
}
