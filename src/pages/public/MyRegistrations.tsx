import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { Link, useNavigationType } from 'react-router-dom'
import RegPanelHint from '../../components/RegPanelHint'
import { CalendarDays, LogOut, RefreshCw, Ticket } from 'lucide-react'
import { isStaff, supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthProvider'
import { colorHex } from '../../lib/colors'
import { ymd } from '../../lib/date'
import { projectDates } from '../../lib/projects'
import { ticketBadge, ticketUrl, type TicketData } from '../../lib/registration'
import { useSiteAccess } from '../../lib/siteAccess'
import { deviceTickets, removeDeviceTicket } from '../../lib/myRegs'
import { useOpenEvents } from '../../lib/openEvents'
import { useUI } from '../../lib/ui'
import EventPlace from '../../components/EventPlace'
import RegCard from '../../components/RegCard'

interface MyReg extends TicketData {
  token: string
  project_id: string
  created_at: string
  /** 屬於登入中的帳號（帳號或 Email 相符）；false＝只憑這台裝置存的代碼查到 */
  mine: boolean
}

const live = (r: MyReg) => ['paid', 'free', 'pending', 'waitlist'].includes(r.status)

/** 要付款的排最前面，其餘照活動日期，未定日期的放最後 */
const byUrgency = (a: MyReg, b: MyReg) =>
  Number(b.status === 'pending') - Number(a.status === 'pending') ||
  (a.starts_on ?? '9999').localeCompare(b.starts_on ?? '9999')

/** 報名者專區：自己所有報名的狀態、付款、入場 QR Code、發票都在這一頁 */
export default function MyRegistrations() {
  const { session, profile, guestLimited, loading, signIn, signOut } = useAuth()
  const [regs, setRegs] = useState<MyReg[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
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

  // 剛從綠界回來時，付款通知可能晚幾秒到：有待付款的報名就每 3 秒更新一次，最多 1 分鐘
  const awaitingPay = Boolean(regs?.some((r) => r.status === 'pending' && !r.transfer))
  useEffect(() => {
    if (!awaitingPay) return
    let n = 0
    const id = setInterval(() => {
      if (++n > 20) return clearInterval(id)
      void load()
    }, 3000)
    return () => clearInterval(id)
  }, [awaitingPay, load])

  // 沒登入的人和一般成員只看得到這一頁，所以把活動報名頁也列出來
  const events = useOpenEvents(!loading && !isStaff(profile?.role))
  const siteOpen = useSiteAccess()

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

  // 已經報名的活動，連結在那筆報名的下方
  const canRegister = (regs || error ? events : []).filter((e) => !current.some((r) => r.slug === e.slug))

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
        {!loading && !session && <RegPanelHint />}

        {!regs && !error && <div className="skeleton" style={{ height: 180 }} />}

        {regs && !error && current.length === 0 && (
          <div className="panel empty-state">
            <Ticket size={28} aria-hidden />
            <p>目前沒有進行中的報名。</p>
          </div>
        )}

        {current.map((r) => (
          <RegCard key={r.token} token={r.token} t={r} onChange={load}>
            <DeviceRow r={r} signedIn={Boolean(session)} onChange={load} />
          </RegCard>
        ))}

        {canRegister.length > 0 && (
          <section className="my-regs-open">
            <h2>活動報名</h2>
            {canRegister.map((e) => (
              <article key={e.slug} className="panel my-reg" style={{ '--pc': colorHex(e.color) } as CSSProperties}>
                <h2>{e.name}</h2>
                <div className="project-meta">
                  <span>
                    <CalendarDays size={14} /> {projectDates(e)}
                  </span>
                  <EventPlace location={e.location} url={e.location_url} size={14} />
                </div>
                <div className="my-reg-actions">
                  <Link to={`/e/${e.slug}`} className="site-btn my-reg-main">
                    前往活動報名頁
                  </Link>
                  {siteOpen && e.id && (
                    <Link to={`/site/event/${e.id}`} className="link">
                      活動介紹
                    </Link>
                  )}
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
                    <details>
                      <summary>
                        <span className="my-regs-past-name">
                          <strong>{r.event}</strong>
                          <small className="muted">
                            {projectDates(r)} · {r.ticket} · {r.name}
                          </small>
                        </span>
                        <span className={`tag ${r.checked_in_at ? 'pos' : st.tone}`}>
                          {r.checked_in_at ? '已參加' : st.label}
                        </span>
                      </summary>
                      <RegCard token={r.token} t={r} onChange={load}>
                        <DeviceRow r={r} signedIn={Boolean(session)} onChange={load} />
                      </RegCard>
                    </details>
                  </li>
                )
              })}
            </ul>
          </details>
        )}

        <details className="refund-policy small my-regs-help">
          <summary>找不到你的報名？</summary>
          <p>
            如果當初用別的 Email 報名，打開那張票券的連結，按「加到我的報名」就會出現在這裡。連結也不見了的話，請聯絡主辦單位，提供報名時的暱稱和
            Email。
          </p>
        </details>
      </div>
    </main>
  )
}

/** 只存在這台裝置的票：加到帳號，或從這台裝置移除 */
function DeviceRow({ r, signedIn, onChange }: { r: MyReg; signedIn: boolean; onChange: () => Promise<void> }) {
  const { confirm } = useUI()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  if (r.mine) return null

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(ticketUrl(r.token))
      setCopied(true)
      setError(null)
    } catch {
      setError(`無法自動複製，請長按這個網址：${ticketUrl(r.token)}`)
    }
  }
  const claim = async () => {
    setBusy(true)
    const { error } = await supabase.rpc('claim_registration', { p_token: r.token })
    setError(error?.message ?? null)
    if (!error) await onChange()
    setBusy(false)
  }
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
    <>
      <div className="my-reg-device small-text">
        <span className="muted">{signedIn ? '這張票只存在這台裝置' : '這張票只存在這台裝置，請保存票券連結，換手機也能打開'}</span>
        {!signedIn && (
          <button className="link-button small-text" onClick={() => void copyLink()}>
            {copied ? '已複製' : '複製票券連結'}
          </button>
        )}
        {signedIn && (
          <button className="link-button small-text" disabled={busy} onClick={claim}>
            加到我的帳號
          </button>
        )}
        <button className="link-button small-text" onClick={forget}>
          從這台裝置移除
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </>
  )
}
