import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { Link, useNavigationType } from 'react-router-dom'
import QRCode from 'qrcode'
import { CalendarDays, CheckCircle2, Clock, LogOut, QrCode, RefreshCw, Ticket } from 'lucide-react'
import { isStaff, supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthProvider'
import { colorHex } from '../../lib/colors'
import { twd, ymd } from '../../lib/date'
import { projectDates } from '../../lib/projects'
import { goToPayment, ticketBadge, ticketUrl, type TicketData } from '../../lib/registration'
import { deviceTickets, removeDeviceTicket } from '../../lib/myRegs'
import { useUI } from '../../lib/ui'
import PayInfoList from '../../components/PayInfoList'
import type { SiteData, SiteEvent } from './SiteCards'
import EventPlace from '../../components/EventPlace'
import RegInfo from '../../components/RegInfo'

interface MyReg extends TicketData {
  token: string
  project_id: string
  created_at: string
  /** 屬於登入中的帳號（帳號或 Email 相符）；false＝只憑這台裝置存的代碼查到 */
  mine: boolean
}

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

const live = (r: MyReg) => ['paid', 'free', 'pending', 'waitlist'].includes(r.status)
const valid = (r: MyReg) => r.status === 'paid' || r.status === 'free'

/** 要付款的排最前面，其餘照活動日期，未定日期的放最後 */
const byUrgency = (a: MyReg, b: MyReg) =>
  Number(b.status === 'pending') - Number(a.status === 'pending') ||
  (a.starts_on ?? '9999').localeCompare(b.starts_on ?? '9999')

/** 報名者專區：自己所有報名的狀態、付款與入場 QR Code */
export default function MyRegistrations() {
  const { session, profile, guestLimited, loading, signIn, signOut } = useAuth()
  const [regs, setRegs] = useState<MyReg[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [qrFor, setQrFor] = useState<MyReg | null>(null)
  const userId = session?.user.id

  useEffect(() => {
    document.title = '我的報名｜夜城'
  }, [])
  // 從其他頁點進來時回到最上面（上一頁不動）
  const navType = useNavigationType()
  useEffect(() => {
    if (navType !== 'POP') window.scrollTo(0, 0)
  }, [navType])

  const load = useCallback(async () => {
    if (loading) return
    const tokens = deviceTickets()
    if (!userId && tokens.length === 0) {
      setRegs([])
      return setError(null)
    }
    const { data, error } = await supabase.rpc('my_registrations', { p_tokens: tokens })
    if (error) return setError(error.message)
    setError(null)
    setRegs(data as MyReg[])
  }, [loading, userId])

  // 回到這個分頁時更新，剛付完款或報到完就會看到新狀態
  useEffect(() => {
    void load()
    const onShow = () => document.visibilityState === 'visible' && void load()
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  }, [load])

  // 一般成員登入後停在這一頁，所以把能報名的活動也列出來
  const [events, setEvents] = useState<SiteEvent[]>([])
  useEffect(() => {
    if (!guestLimited) return setEvents([])
    void supabase.rpc('public_site').then(({ data }) => setEvents((data as SiteData | null)?.upcoming ?? []))
  }, [guestLimited])

  const refresh = async () => {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }

  const login = () => {
    localStorage.setItem('nc_after_login', '/my')
    void signIn()
  }

  const today = ymd(new Date())
  const list = regs ?? []
  const liveProjects = new Set(list.filter(live).map((r) => r.project_id))
  const ended = (r: MyReg) => Boolean(r.starts_on && (r.ends_on ?? r.starts_on) < today)
  const current = list.filter((r) => live(r) && !ended(r)).sort(byUrgency)
  // 同一場活動已經重新報名成功，就不用再列出逾時或取消的那幾筆
  const past = list.filter((r) => !current.includes(r) && (live(r) || r.status === 'refunded' || !liveProjects.has(r.project_id)))

  const canRegister = events.filter((e) => e.reg_slug && !liveProjects.has(e.id))

  return (
    <main className="public-shell">
      <div className="my-regs">
        <div className="my-regs-head">
          <h1>我的報名</h1>
          <div className="my-regs-tools">
            {list.length > 0 && (
              <button className="ghost small" onClick={refresh} disabled={refreshing}>
                <RefreshCw size={14} /> {refreshing ? '更新中…' : '更新狀態'}
              </button>
            )}
            {/* 這一頁沒有導覽列，登出和回平台的入口放在這裡 */}
            {profile && profile.role !== 'pending' && !guestLimited && (
              <Link to="/" className="link small-text">
                回平台
              </Link>
            )}
            {session && (
              <button className="ghost small" onClick={() => void signOut()}>
                <LogOut size={14} /> 登出
              </button>
            )}
          </div>
        </div>

        {error && (
          <p className="error">
            暫時讀不到報名資料，請稍後再試。
            {isStaff(profile?.role) && `（${error}；請確認已執行 0038 的 SQL）`}
          </p>
        )}

        {!loading && !session && (
          <div className="panel my-regs-login">
            <div>
              <strong>用 Discord 登入，換手機也找得到票</strong>
              <p className="muted small-text">
                會列出你登入後的報名，以及報名 Email 和 Discord Email 相同的票。沒登入時，這裡只顯示用這台裝置報名的票。
              </p>
            </div>
            <button onClick={login}>用 Discord 登入</button>
          </div>
        )}

        {!regs && !error && <div className="skeleton" style={{ height: 180 }} />}

        {regs && !error && current.length === 0 && (
          <div className="panel empty-state">
            <Ticket size={28} aria-hidden />
            <p>目前沒有進行中的報名。</p>
            <Link to="/site" className="site-btn small">
              看看近期活動
            </Link>
          </div>
        )}

        {current.map((r) => (
          <RegCard key={r.token} r={r} signedIn={Boolean(session)} today={today} onQr={() => setQrFor(r)} onChange={load} />
        ))}

        {canRegister.length > 0 && (
          <section className="my-regs-open">
            <h2>可以報名的活動</h2>
            {canRegister.map((e) => (
              <article key={e.id} className="panel my-reg" style={{ '--pc': colorHex(e.color) } as CSSProperties}>
                <h2>{e.name}</h2>
                <div className="project-meta">
                  <span>
                    <CalendarDays size={14} /> {projectDates(e)}
                  </span>
                  <EventPlace location={e.location} url={e.location_url} size={14} />
                </div>
                <div className="my-reg-actions">
                  <Link to={`/e/${e.reg_slug}`} className="site-btn my-reg-main">
                    前往報名
                  </Link>
                  <Link to={`/site/event/${e.id}`} className="link">
                    活動介紹
                  </Link>
                </div>
              </article>
            ))}
          </section>
        )}

        {guestLimited && <p className="muted small-text">目前開放活動報名與票券，其他功能之後再開放。</p>}

        {past.length > 0 && (
          <details className="my-regs-past">
            <summary>過去、取消或逾時的報名（{past.length}）</summary>
            <ul>
              {past.map((r) => {
                const st = ticketBadge(r)
                return (
                  <li key={r.token}>
                    <Link to={`/r/${r.token}`}>
                      <strong>{r.event}</strong>
                      <small className="muted">
                        {projectDates(r)} · {r.ticket} · {r.name}
                      </small>
                    </Link>
                    <span className={`tag ${r.checked_in_at ? 'pos' : st.tone}`}>
                      {r.checked_in_at ? '已參加' : st.label}
                    </span>
                  </li>
                )
              })}
            </ul>
          </details>
        )}

        <details className="refund-policy small my-regs-help">
          <summary>找不到你的報名？</summary>
          <p>
            如果當初用別的 Email 報名，打開那張票券的連結，按「加到我的報名」就會出現在這裡。連結也不見了的話，請聯絡主辦單位，提供報名時的姓名和
            Email。
          </p>
        </details>
      </div>
      {qrFor && <QrDialog r={qrFor} onClose={() => setQrFor(null)} />}
    </main>
  )
}

function RegCard({
  r,
  signedIn,
  today,
  onQr,
  onChange,
}: {
  r: MyReg
  signedIn: boolean
  today: string
  onQr: () => void
  onChange: () => Promise<void>
}) {
  const { confirm } = useUI()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const st = ticketBadge(r)
  const isToday = Boolean(r.starts_on && r.starts_on <= today && today <= (r.ends_on ?? r.starts_on))

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }
  const claim = () =>
    run(async () => {
      const { error } = await supabase.rpc('claim_registration', { p_token: r.token })
      if (error) throw new Error(error.message)
      await onChange()
    })
  const forget = async () => {
    const ok = await confirm({
      title: '從這台裝置移除這張票？',
      body: '報名本身不會取消，但之後要用票券連結才找得到這張票。',
      okLabel: '移除',
    })
    if (!ok) return
    removeDeviceTicket(r.token)
    void onChange()
  }

  return (
    <article className="panel my-reg" style={{ '--pc': colorHex(r.color) } as CSSProperties}>
      <div className="my-reg-top">
        <span className={`tag ${st.tone}`}>{st.label}</span>
        {isToday && <span className="tag accent">今天</span>}
      </div>
      <h2>
        {r.event_page && r.slug ? (
          <Link to={`/e/${r.slug}`} className="place-link">
            {r.event}
          </Link>
        ) : (
          r.event
        )}
      </h2>
      <div className="project-meta">
        <span>
          <CalendarDays size={14} /> {projectDates(r)}
        </span>
        <EventPlace location={r.location} url={r.location_url} size={14} />
      </div>
      <p className="my-reg-line">
        {r.name} · {r.ticket} · {r.amount ? twd(r.amount) : '免費'}
      </p>

      {r.status === 'waitlist' && (
        <p className="my-reg-note">
          <Clock size={15} /> 候補第 {r.waitlist_position ?? '?'} 位。有名額時主辦會聯絡你，這裡也會出現付款按鈕。
        </p>
      )}
      {r.status === 'pending' && r.pay_info && (
        <div className="ticket-pending pay-info">
          <PayInfoList info={r.pay_info} />
          <p className="muted small-text">入帳後可能要等幾分鐘才會更新。</p>
        </div>
      )}
      {r.status === 'pending' && r.transfer?.reported_at && (
        <p className="my-reg-note">
          <Clock size={15} /> 已回報匯款（末 5 碼 {r.transfer.last5}），主辦確認收到後就報名成功。
        </p>
      )}
      {r.status === 'pending' && !r.pay_info && !r.transfer?.reported_at && r.pay_before && (
        <p className="my-reg-note warn">
          <Clock size={15} /> {r.promoted && '你已從候補遞補成功！'}請在 {fmt(r.pay_before)} 前完成付款，逾時名額會釋出。
        </p>
      )}
      {r.checked_in_at && (
        <p className="my-reg-note pos">
          <CheckCircle2 size={15} /> 已於 {fmt(r.checked_in_at)} 完成報到
        </p>
      )}

      {live(r) && <RegInfo notice={r.notice} answers={r.answers} />}

      <div className="my-reg-actions">
        {r.status === 'pending' && r.transfer && !r.transfer.reported_at && (
          <Link to={`/r/${r.token}`} className="button-like my-reg-main">
            查看匯款帳戶並回報
          </Link>
        )}
        {r.status === 'pending' && !r.pay_info && !r.transfer && (
          <button className="my-reg-main" disabled={busy} onClick={() => run(() => goToPayment(r.token))}>
            {busy ? '請稍候…' : `前往付款 ${twd(r.amount)}`}
          </button>
        )}
        {valid(r) && !r.checked_in_at && (
          <button className="my-reg-main" onClick={onQr}>
            <QrCode size={17} /> 出示入場 QR Code
          </button>
        )}
        <Link to={`/r/${r.token}`} className="link">
          票券與發票明細
        </Link>
        {r.event_page && r.slug && (
          <Link to={`/e/${r.slug}`} className="link">
            活動報名頁
          </Link>
        )}
      </div>
      {!r.mine && (
        <div className="my-reg-device small-text">
          <span className="muted">這張票只存在這台裝置</span>
          {signedIn && (
            <button className="link-button small-text" disabled={busy} onClick={claim}>
              加到我的帳號
            </button>
          )}
          <button className="link-button small-text" onClick={forget}>
            從這台裝置移除
          </button>
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </article>
  )
}

function QrDialog({ r, onClose }: { r: MyReg; onClose: () => void }) {
  const [qr, setQr] = useState('')
  useEffect(() => {
    QRCode.toDataURL(ticketUrl(r.token), { margin: 1, width: 640, errorCorrectionLevel: 'M' }).then(setQr)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [r.token, onClose])
  return (
    <div className="modal-backdrop my-qr-backdrop" onClick={onClose}>
      <div className="modal my-qr" role="dialog" aria-modal="true" aria-label="入場 QR Code" onClick={(e) => e.stopPropagation()}>
        <strong>{r.event}</strong>
        {qr && <img src={qr} alt="報到用 QR Code" />}
        <div>
          <strong className="my-qr-name">{r.name}</strong>
          <span className="muted">{r.ticket}</span>
        </div>
        <p className="muted small-text">報到時請把螢幕調亮。會場收訊可能不好，建議先截圖。</p>
        <button autoFocus onClick={onClose}>
          關閉
        </button>
      </div>
    </div>
  )
}
