import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { CalendarDays, Clock, Ticket } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { colorHex } from '../../lib/colors'
import { projectDates } from '../../lib/projects'
import { goToPayment, invoiceError } from '../../lib/registration'
import { saveDeviceTicket } from '../../lib/myRegs'
import { rememberEvent } from '../../lib/openEvents'
import { forgetRegLink, useRegLink } from '../../lib/regLink'
import InvoiceFields from '../../components/InvoiceFields'
import { twd } from '../../lib/date'
import type { InvoiceInfo, RegQuestion } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthProvider'
import { discordAccountName } from '../../lib/discord'
import EventPhotos from '../../components/EventPhotos'
import RegPanelHint from '../../components/RegPanelHint'
import EventPlace from '../../components/EventPlace'
import ShareButton from '../../components/ShareButton'
import { shareEventUrl, shareText } from '../../lib/share'
import MentionText from '../../components/MentionText'
import MdPreview from '../../components/MdPreview'

interface PublicTicket {
  id: string
  name: string
  price: number
  description: string | null
  remaining: number | null
  sale_starts_at?: string | null
  sale_ends_at?: string | null
  on_sale?: boolean
}

interface PublicEventData {
  name: string
  starts_on: string | null
  ends_on: string | null
  location: string | null
  location_url?: string | null
  intro: string | null
  /** 活動圖片（0075） */
  photos?: string[]
  color: string
  deadline: string | null
  open: boolean
  tickets: PublicTicket[]
  waitlist?: boolean
  /** 免登入報名（0101） */
  open_reg?: boolean
  questions?: RegQuestion[]
  refund_policy?: string | null
  has_codes?: boolean
  offline_pay?: boolean
  pay_method?: 'ecpay' | 'transfer'
  /** 銀行轉帳的匯款帳戶（0062） */
  transfer_info?: string | null
  invoice?: boolean
}

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

/** 去登入前先記住填到一半的內容，回來時還原（只存在這個分頁） */
const draftKey = (slug: string) => `nc_reg_draft_${slug}`
interface Draft {
  ticket: string
  form: { name: string; email: string; phone: string; note: string }
  answers: Record<string, string>
}
function readDraft(slug: string): Draft | null {
  try {
    return JSON.parse(sessionStorage.getItem(draftKey(slug)) ?? 'null') as Draft | null
  } catch {
    return null
  }
}

export default function PublicEvent() {
  const { slug = '' } = useParams()
  const navigate = useNavigate()
  const { session, profile, loading: authLoading, signIn, nameSync, syncName } = useAuth()
  const [draft] = useState(() => readDraft(slug))
  const [ev, setEv] = useState<PublicEventData | null>(null)
  const [missing, setMissing] = useState(false)
  const [ticket, setTicket] = useState('')
  const [form, setForm] = useState(draft?.form ?? { name: '', email: '', phone: '', note: '' })
  const [agree, setAgree] = useState(false)
  const [agreeRefund, setAgreeRefund] = useState(false)
  const [answers, setAnswers] = useState<Record<string, string>>(draft?.answers ?? {})
  const [invoice, setInvoice] = useState<InvoiceInfo>({ type: 'member' })
  const [code, setCode] = useState('')
  const [codeInfo, setCodeInfo] = useState<{ code: string; ticket: string; discount: number; amount: number } | null>(
    null,
  )
  const [codeError, setCodeError] = useState<string | null>(null)
  const [last5, setLast5] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // 同一個 Discord 帳號只能報名一次（0073）：已經報名就不顯示表單。null＝還在查；查不到時照常顯示，由資料庫擋
  const [registered, setRegistered] = useState<{ status: string } | false | null>(null)
  const userId = session?.user.id
  // 機器人給的專用連結（0099）。已經登入就用登入的帳號，不看連結
  const linkInfo = useRegLink(slug)
  const link = !session && linkInfo && linkInfo !== 'bad' ? linkInfo : null
  // 夥伴幫沒有 Discord 的人產生的連結，先填好名字
  const guestName = link?.guest ? link.name : ''
  useEffect(() => {
    if (guestName) setForm((f) => (f.name ? f : { ...f, name: guestName }))
  }, [guestName])
  useEffect(() => {
    if (!userId) return
    let alive = true
    setRegistered(null)
    void supabase.rpc('my_registrations', { p_tokens: [] }).then(({ data }) => {
      const mine = (data as { slug: string | null; status: string }[] | null) ?? []
      const live = ['paid', 'free', 'pending', 'waitlist']
      if (alive) setRegistered(mine.find((r) => r.slug === slug.toLowerCase() && live.includes(r.status)) ?? false)
    })
    return () => {
      alive = false
    }
  }, [userId, slug])

  useEffect(() => {
    supabase.rpc('public_event', { p_slug: slug }).then(({ data, error }) => {
      if (error || !data) return setMissing(true)
      const e = data as PublicEventData
      setEv(e)
      rememberEvent(slug)
      document.title = `${e.name}｜夜城活動報名`
      const open = e.tickets.filter((t) => t.remaining !== 0 && t.on_sale !== false)
      const first = open.find((t) => t.id === draft?.ticket) ?? open[0]
      if (first) setTicket(first.id)
    })
    // 匯款帳戶登入後才讀得到（0074），所以登入狀態改變時要重讀
  }, [slug, draft, userId])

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

  // 免登入報名（0101）：沒登入，也沒有專用連結
  const openReg = Boolean(ev.open_reg && !session && !authLoading && !link && linkInfo !== null)
  const needLogin = !authLoading && !session && !openReg && (linkInfo === undefined || linkInfo === 'bad')
  const chosen = ev.tickets.find((t) => t.id === ticket)
  const chosenFull = chosen?.remaining === 0
  const joiningWaitlist = Boolean(chosenFull && ev.waitlist)
  const discount =
    codeInfo && codeInfo.ticket === ticket && codeInfo.code === code.trim().toUpperCase() ? codeInfo : null
  const price = chosen ? chosen.price - (discount?.discount ?? 0) : 0
  // 銀行轉帳：先匯款、填末 5 碼才能送出；候補不用先匯款
  const transferNow = ev.pay_method === 'transfer' && price > 0 && !joiningWaitlist

  const applyCode = async () => {
    setCodeError(null)
    setCodeInfo(null)
    if (!code.trim() || !chosen) return
    const { data, error } = await supabase.rpc('check_discount', { p_slug: slug, p_ticket: ticket, p_code: code })
    if (error) return setCodeError(error.message)
    const d = data as { discount: number; amount: number }
    setCodeInfo({ code: code.trim().toUpperCase(), ticket, ...d })
  }
  // 會自動存進報名資料的 Discord 名稱：在夜城伺服器裡用伺服器暱稱，不在就用 Discord 名稱
  const accountName = discordAccountName(session)
  const sessionName =
    (profile?.guild_synced_at && !nameSync?.absent ? profile.display_name : accountName) ?? profile?.display_name
  // 沒有 Discord 的人不會存 Discord 名稱
  const discordName = link ? (link.guest ? null : link.name) : openReg ? null : sessionName
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }))

  const login = () => {
    sessionStorage.setItem(draftKey(slug), JSON.stringify({ ticket, form, answers }))
    localStorage.setItem('nc_after_login', `/e/${slug}`)
    void signIn()
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!session && !link && !openReg) return setError('請先登入再報名')
    if (!chosen) return setError('請選擇票種')
    if (!form.name.trim()) return setError('請填寫暱稱')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) return setError('Email 格式不正確')
    if (openReg && form.phone.replace(/\D/g, '').length < 8) return setError('請填寫手機號碼，主辦單位才聯絡得到你')
    for (const q of ev.questions ?? []) {
      if (q.required && !answers[q.id]?.trim()) return setError(`請回答「${q.label}」`)
    }
    const needInvoice = ev.invoice !== false && chosen.price > 0
    if (needInvoice) {
      const invErr = invoiceError(invoice)
      if (invErr) return setError(invErr)
    }
    if (transferNow && !/^\d{5}$/.test(last5)) return setError('請先匯款，再填寫你的帳號末 5 碼')
    if (ev.refund_policy && !agreeRefund) return setError('請勾選同意退費規定')
    if (!agree) return setError('請勾選同意個人資料使用說明')
    setBusy(true)
    // 送出前再查一次夜城伺服器暱稱，存進報名資料的才是最新的；查不到或太慢就用已知的名稱
    const latest = link || openReg
      ? null
      : await Promise.race([syncName(), new Promise<null>((done) => setTimeout(() => done(null), 4000))])
    const inGuild = !(latest ?? nameSync)?.absent
    const { data, error } = await supabase.rpc('register_event', {
      p_slug: slug,
      p_ticket: ticket,
      p_name: form.name,
      p_email: form.email,
      p_phone: form.phone || null,
      p_note: form.note || null,
      p_code: discount ? discount.code : null,
      p_answers: answers,
      p_waitlist: joiningWaitlist,
      ...(transferNow ? { p_last5: last5 } : {}),
      // 名稱由資料庫填；只有不在夜城伺服器時才需要說明（0072）
      ...(inGuild ? {} : { p_in_guild: false }),
      ...(link ? { p_link: link.token } : {}),
    })
    if (error) {
      setBusy(false)
      return setError(error.message)
    }
    const r = data as { token: string; status: string }
    saveDeviceTicket(r.token)
    sessionStorage.removeItem(draftKey(slug))
    forgetRegLink(slug)
    if (needInvoice) {
      const { error: invError } = await supabase.rpc('set_registration_invoice', {
        p_token: r.token,
        p_invoice: invoice,
      })
      if (invError) {
        setBusy(false)
        setError(`${invError.message}（報名已保留，可在「我的報名」修改發票資訊）`)
        return navigate('/my')
      }
    }
    if (r.status === 'free' || r.status === 'waitlist' || ev.pay_method === 'transfer') return navigate('/my')
    try {
      await goToPayment(r.token)
    } catch (err) {
      setBusy(false)
      setError((err as Error).message)
      navigate('/my')
    }
  }

  return (
    <div className="public-shell" style={{ ['--pc' as string]: colorHex(ev.color) }}>
      <header className="public-brand">
        <img className="brand-mark" src="./icons/logo-64.png" alt="" />
        夜城活動報名
        <Link to="/my" className="public-brand-link">
          <Ticket size={15} /> 我的報名
        </Link>
      </header>

      <div className="public-hero">
        <h1>{ev.name}</h1>
        <div className="project-meta">
          <span>
            <CalendarDays size={15} /> {projectDates(ev)}
            {ev.starts_on && ` · ${ev.starts_on.slice(0, 4)}`}
          </span>
          <EventPlace location={ev.location} url={ev.location_url} size={15} />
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
        <ShareButton className="ghost share-open" title={ev.name} text={shareText(ev)} url={shareEventUrl(slug)} />
      </div>

      <div className="public-body">
        {ev.intro && <MentionText className="public-intro" text={ev.intro} onTagClick={null} />}
        <EventPhotos photos={ev.photos} />

        {ev.open && link && (
          <div className="panel my-regs-login">
            <div>
              <strong>{link.name}，直接填資料就能報名</strong>
              <p className="muted small-text">這是你的專用連結，不用登入，報名成功後就會失效。請不要傳給別人。</p>
            </div>
          </div>
        )}
        {ev.open && !authLoading && !session && linkInfo === 'bad' && (
          <p className="error">這個專用連結已經用過或過期了，請回 Discord 再按一次「報名與點餐」，或請夥伴重新給你一個。</p>
        )}
        {ev.open && needLogin && <RegPanelHint />}
        {ev.open && openReg && (
          <div className="panel my-regs-login">
            <div>
              <strong>不用登入，直接填資料就能報名</strong>
              <p className="muted small-text">有 Discord 的話，先登入再報名，票券會存到你的帳號，換手機也找得到。</p>
            </div>
            <button type="button" className="ghost" onClick={login}>
              用 Discord 登入
            </button>
          </div>
        )}
        {ev.open && needLogin && (
          <div className="panel my-regs-login">
            <div>
              <strong>報名前請先登入</strong>
              <p className="muted small-text">
                登入 Discord 後才能填寫報名資料。票券會存到你的帳號，換手機也能在「我的報名」找到。
              </p>
            </div>
            <button type="button" onClick={login}>
              用 Discord 登入
            </button>
          </div>
        )}

        {session && registered && (
          <div className="panel my-regs-login">
            <div>
              <strong>你已經報名這場活動了</strong>
              <p className="muted small-text">
                {registered.status === 'pending'
                  ? '付款或匯款還沒確認，請到「我的報名」查看進度。'
                  : registered.status === 'waitlist'
                    ? '你在候補名單上，請到「我的報名」查看順位。'
                    : '請到「我的報名」查看票券。'}
                同一個 Discord 帳號不能重複報名。
              </p>
            </div>
            <Link to="/my" className="button-like primary">
              我的報名
            </Link>
          </div>
        )}

        {session && registered ? null : !ev.open ? (
          <div className="panel public-closed">報名已截止，謝謝大家的支持！</div>
        ) : (
          <form className="panel public-form" onSubmit={submit}>
            <h3>
              <Ticket size={17} /> 選擇票種
            </h3>
            <div className="ticket-options">
              {ev.tickets.map((t) => {
                const soldOut = t.remaining === 0
                const notYet = Boolean(
                  t.sale_starts_at && t.on_sale === false && new Date(t.sale_starts_at) > new Date(),
                )
                const ended = t.on_sale === false && !notYet
                const blocked = notYet || ended || (soldOut && !ev.waitlist)
                return (
                  <label
                    key={t.id}
                    className={`ticket-option ${ticket === t.id ? 'on' : ''} ${blocked ? 'sold-out' : ''}`}
                  >
                    <input
                      type="radio"
                      name="ticket"
                      value={t.id}
                      disabled={blocked}
                      checked={ticket === t.id}
                      onChange={() => setTicket(t.id)}
                    />
                    <div className="ticket-option-text">
                      <strong>{t.name}</strong>
                      {t.description && <MentionText className="muted small-text" text={t.description} onTagClick={null} />}
                      {t.on_sale !== false && t.sale_ends_at && (
                        <small className="warn-text">販售到 {fmt(t.sale_ends_at)}</small>
                      )}
                    </div>
                    <div className="ticket-option-price">
                      <strong>{t.price ? twd(t.price) : '免費'}</strong>
                      <small className={blocked || soldOut ? 'neg' : 'muted'}>
                        {notYet
                          ? `${fmt(t.sale_starts_at!)} 開賣`
                          : ended
                            ? '已停售'
                            : soldOut
                              ? ev.waitlist
                                ? '額滿・可候補'
                                : '已額滿'
                              : t.remaining != null
                                ? `剩 ${t.remaining} 位`
                                : ''}
                      </small>
                    </div>
                  </label>
                )
              })}
              {ev.tickets.length === 0 && <p className="muted">還沒有開放的票種。</p>}
            </div>

            {(link || openReg || (session && registered === false)) && (
              <>
                <h3>報名資料</h3>
                <div className="public-fields">
                  <label>
                    <span>暱稱 *</span>
                    <input
                      value={form.name}
                      maxLength={50}
                      onChange={(e) => set('name', e.target.value)}
                      autoComplete="nickname"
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
                    <span>手機{openReg && ' *'}</span>
                    <input
                      type="tel"
                      value={form.phone}
                      maxLength={30}
                      onChange={(e) => set('phone', e.target.value)}
                      autoComplete="tel"
                    />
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
                    <MdPreview text={form.note} />
                  </label>
                </div>
                {discordName && (
                  <p className="muted small-text reg-discord">報名時會一併保存你的 Discord 名稱：{discordName}</p>
                )}
                {(ev.questions?.length ?? 0) > 0 && (
                  <>
                    <h3>其他問題</h3>
                    <div className="public-fields">
                      {ev.questions!.map((q) => (
                        <label key={q.id} className={q.type === 'textarea' ? 'full' : ''}>
                          <span>
                            {q.label}
                            {q.required && ' *'}
                          </span>
                          {q.type === 'select' ? (
                            <select
                              value={answers[q.id] ?? ''}
                              onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                            >
                              <option value="">請選擇</option>
                              {(q.options ?? []).map((o) => (
                                <option key={o} value={o}>
                                  {o}
                                </option>
                              ))}
                            </select>
                          ) : q.type === 'textarea' ? (
                            <>
                              <textarea
                                rows={3}
                                maxLength={500}
                                value={answers[q.id] ?? ''}
                                onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                              />
                              <MdPreview text={answers[q.id] ?? ''} />
                            </>
                          ) : (
                            <input
                              maxLength={200}
                              value={answers[q.id] ?? ''}
                              onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                            />
                          )}
                        </label>
                      ))}
                    </div>
                  </>
                )}

                {ev.has_codes && chosen && chosen.price > 0 && (
                  <div className="code-row">
                    <input
                      placeholder="折扣碼（選填）"
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value.toUpperCase())
                        setCodeError(null)
                      }}
                      onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), void applyCode())}
                    />
                    <button type="button" className="ghost" onClick={() => void applyCode()} disabled={!code.trim()}>
                      套用
                    </button>
                    {discount && <span className="pos small-text">已折抵 {twd(discount.discount)}</span>}
                    {codeError && <span className="error small-text">{codeError}</span>}
                  </div>
                )}

                {ev.invoice !== false && chosen && chosen.price > 0 && (
                  <>
                    <h3>發票</h3>
                    <InvoiceFields value={invoice} onChange={setInvoice} />
                  </>
                )}

                {transferNow && (
                  <>
                    <h3>匯款</h3>
                    <div className="pay-info transfer-now">
                      <p className="muted">
                        請先匯款 {twd(price)} 到下面的帳戶，再填寫你的帳號末 5 碼送出報名。
                      </p>
                      <dl>
                        <dt>匯款金額</dt>
                        <dd>
                          <strong>{twd(price)}</strong>
                        </dd>
                        <dt>匯款帳戶</dt>
                        <dd className="pre">{link?.transfer_info ?? ev.transfer_info ?? '請聯絡主辦單位'}</dd>
                      </dl>
                    </div>
                    <div className="public-fields">
                      <label>
                        <span>你的帳號末 5 碼 *</span>
                        <input
                          inputMode="numeric"
                          maxLength={5}
                          placeholder="匯款完成後填寫"
                          value={last5}
                          onChange={(e) => setLast5(e.target.value.replace(/\D/g, ''))}
                        />
                      </label>
                    </div>
                  </>
                )}

                {ev.refund_policy && (
                  <div className="refund-policy">
                    <strong>退費規定</strong>
                    <MentionText text={ev.refund_policy} onTagClick={null} />
                    <label className="check">
                      <input type="checkbox" checked={agreeRefund} onChange={(e) => setAgreeRefund(e.target.checked)} />
                      我已閱讀並同意退費規定
                    </label>
                  </div>
                )}

                <label className="check">
                  <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                  我同意夜城使用以上資料聯絡活動相關事宜
                </label>
                {error && (
                  <p className="error">
                    {error}
                    {error.includes('已經報名') && (
                      <>
                        {' '}
                        <Link to="/my" className="link">
                          到「我的報名」查看
                        </Link>
                      </>
                    )}
                  </p>
                )}
                <button type="submit" className="public-submit" disabled={busy || !chosen}>
                  {busy
                    ? '處理中…'
                    : joiningWaitlist
                      ? '登記候補'
                      : price > 0
                        ? `${transferNow ? '我已匯款，送出報名' : '前往付款'} ${twd(price)}${discount ? `（原價 ${twd(chosen!.price)}）` : ''}`
                        : '送出報名'}
                </button>
                {joiningWaitlist && (
                  <p className="muted small-text center">
                    這個票種已額滿。登記候補後，有名額時主辦會聯絡你並提供付款連結，候補不需要先付款。
                  </p>
                )}
                {chosen && price > 0 && !joiningWaitlist && (
                  <p className="muted small-text center">
                    {ev.pay_method === 'transfer'
                      ? '送出後由主辦核對匯款，確認收到款項後才算報名成功。'
                      : ev.offline_pay
                      ? '付款由綠界科技處理，可用信用卡、ATM 轉帳、超商代碼、行動支付等方式。選 ATM 或超商的話，名額會保留到繳費期限。'
                      : '付款由綠界科技處理，可用信用卡、網路 ATM、行動支付等方式。名額保留 30 分鐘。'}
                  </p>
                )}
              </>
            )}
          </form>
        )}
      </div>
    </div>
  )
}
