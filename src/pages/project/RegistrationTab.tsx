import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Paperclip,
  Pencil,
  Percent,
  Plus,
  ScanLine,
  Search,
  Ticket,
  Trash2,
  UserCheck,
} from 'lucide-react'
import {
  supabase,
  type Account,
  type DiscountCode,
  type Profile,
  type Project,
  type RegQuestion,
  type Registration,
  type RegStatus,
  type TicketType,
  type Transaction,
} from '../../lib/supabase'
import { eventUrl, isExpired, regBadge, ticketUrl, invoiceLabel, refundMethods } from '../../lib/registration'
import { questionGroups } from '../../lib/regGroups'
import { countRegs, regCountNote } from '../../lib/regCount'
import RegMeter from '../../components/RegMeter'
import { useRealtime } from '../../lib/realtime'
import { twd } from '../../lib/date'
import { plainText } from '../../lib/markdown'
import { useUI } from '../../lib/ui'
import Drawer from '../../components/Drawer'
import CheckInScanner from '../../components/CheckInScanner'
import MentionText from '../../components/MentionText'
import DiscordLink from './DiscordLink'
import RegAccount, { ConfirmTransfer } from './RegAccount'
import RegLinkDrawer from './RegLinkDrawer'
import RegEdit from './RegEdit'
import RegNote from './RegNote'
import RegPayment from './RegPayment'
import TransferProofs from './TransferProofs'
import MdPreview from '../../components/MdPreview'

type Filter = 'valid' | 'pending' | 'waitlist' | 'checked' | 'refund' | 'all'

const toLocalInput = (iso: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

/** 票種販售期間（早鳥票用） */
function saleText(t: TicketType) {
  const now = Date.now()
  if (t.sale_starts_at && new Date(t.sale_starts_at).getTime() > now) return `・${fmtDate(t.sale_starts_at)} 開賣`
  if (t.sale_ends_at && new Date(t.sale_ends_at).getTime() <= now) return '・已截止販售'
  if (t.sale_ends_at) return `・賣到 ${fmtDate(t.sale_ends_at)}`
  return ''
}

export default function RegistrationTab({
  project,
  accounts,
  txns,
  members,
  isAdmin,
  onProjectSaved,
  onTxnsChanged,
}: {
  project: Project
  accounts: Account[]
  txns: Transaction[]
  members: Profile[]
  isAdmin: boolean
  onProjectSaved: () => void
  onTxnsChanged: () => Promise<void> | void
}) {
  const { toast, confirm } = useUI()
  const [tickets, setTickets] = useState<TicketType[]>([])
  const [regs, setRegs] = useState<Registration[]>([])
  const [loaded, setLoaded] = useState(false)
  const [editingTicket, setEditingTicket] = useState<Partial<TicketType> | null>(null)
  const [openReg, setOpenReg] = useState<Registration | null>(null)
  /** 正在選收入帳戶、準備確認收款的報名 */
  const [confirming, setConfirming] = useState<Registration | null>(null)
  const [scanning, setScanning] = useState(false)
  const [linking, setLinking] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('valid')
  /** 依單選題的回答分類名單：題目 ID → 分類 */
  const [groupFilter, setGroupFilter] = useState<Record<string, string>>({})

  // 報名設定表單
  const [enabled, setEnabled] = useState(project.reg_enabled)
  const [slug, setSlug] = useState(project.reg_slug ?? '')
  const [deadline, setDeadline] = useState(toLocalInput(project.reg_deadline))
  const [intro, setIntro] = useState(project.reg_intro ?? '')
  const [notice, setNotice] = useState(project.reg_notice ?? '')
  const [accountId, setAccountId] = useState(project.reg_account_id ?? '')
  const [waitlist, setWaitlist] = useState(project.reg_waitlist ?? false)
  const [regOpen, setRegOpen] = useState(project.reg_open ?? false)
  const [refundPolicy, setRefundPolicy] = useState(project.reg_refund_policy ?? '')
  const [questions, setQuestions] = useState<RegQuestion[]>(project.reg_questions ?? [])
  const [codes, setCodes] = useState<DiscountCode[]>([])
  const [codeUses, setCodeUses] = useState<Record<string, number>>({})
  const [editingCode, setEditingCode] = useState<Partial<DiscountCode> | null>(null)
  const [offlinePay, setOfflinePay] = useState(project.reg_offline_pay ?? false)
  const [offlineDays, setOfflineDays] = useState(project.reg_offline_days ?? 2)
  const [payMethod, setPayMethod] = useState(project.reg_pay_method ?? 'ecpay')
  const [transferInfo, setTransferInfo] = useState(project.reg_transfer_info ?? '')
  const dirty =
    payMethod !== (project.reg_pay_method ?? 'ecpay') ||
    transferInfo !== (project.reg_transfer_info ?? '') ||
    enabled !== project.reg_enabled ||
    slug !== (project.reg_slug ?? '') ||
    deadline !== toLocalInput(project.reg_deadline) ||
    intro !== (project.reg_intro ?? '') ||
    notice !== (project.reg_notice ?? '') ||
    accountId !== (project.reg_account_id ?? '') ||
    waitlist !== (project.reg_waitlist ?? false) ||
    regOpen !== (project.reg_open ?? false) ||
    refundPolicy !== (project.reg_refund_policy ?? '') ||
    offlinePay !== (project.reg_offline_pay ?? false) ||
    offlineDays !== (project.reg_offline_days ?? 2) ||
    JSON.stringify(questions) !== JSON.stringify(project.reg_questions ?? [])

  const load = useCallback(async () => {
    const [t, r, c] = await Promise.all([
      supabase.from('ticket_types').select('*').eq('project_id', project.id).order('sort').order('price'),
      supabase.from('registrations').select('*').eq('project_id', project.id).order('created_at', { ascending: false }),
      supabase.from('discount_codes').select('*').eq('project_id', project.id).order('created_at'),
    ])
    if (t.error) toast(t.error.message, 'error')
    setTickets((t.data as TicketType[]) ?? [])
    const rs = (r.data as Registration[]) ?? []
    setRegs(rs)
    setCodes((c.data as DiscountCode[]) ?? [])
    const uses: Record<string, number> = {}
    for (const x of rs)
      if (x.discount_code && (x.status === 'paid' || x.status === 'free' || x.status === 'waitlist'))
        uses[x.discount_code] = (uses[x.discount_code] ?? 0) + 1
    setCodeUses(uses)
    setLoaded(true)
  }, [project.id, toast])

  useEffect(() => {
    void load()
  }, [load])
  useRealtime('registrations', load)
  useRealtime('ticket_types', load)
  useRealtime('discount_codes', load)

  // 從搜尋進來：?reg=報名ID 直接打開
  const [params, setParams] = useSearchParams()
  const regParam = params.get('reg')
  useEffect(() => {
    if (!regParam || !loaded) return
    const r = regs.find((x) => x.id === regParam)
    if (r) setOpenReg(r)
    setParams({ tab: 'reg' }, { replace: true })
  }, [regParam, loaded, regs, setParams])

  const valid = regs.filter((r) => r.status === 'paid' || r.status === 'free')
  const revenue = regs.filter((r) => r.status === 'paid').reduce((s, r) => s + r.amount, 0)
  const checked = valid.filter((r) => r.checked_in_at).length
  const pendingCount = regs.filter((r) => r.status === 'pending' && !isExpired(r)).length
  const waitCount = regs.filter((r) => r.status === 'waitlist').length
  const refundCount = regs.filter((r) => r.status === 'refunded').length
  const refundPending = regs.filter((r) => r.refund_status === 'pending').length
  const regCount = countRegs(tickets, regs)
  const soldBy = (id: string) => valid.filter((r) => r.ticket_type_id === id).length

  // 狀態與搜尋篩過的名單，分類人數以這份計算
  const listed = useMemo(() => {
    const q = query.trim().toLowerCase()
    return regs.filter((r) => {
      if (filter === 'valid' && !(r.status === 'paid' || r.status === 'free')) return false
      if (filter === 'pending' && !(r.status === 'pending' && !isExpired(r))) return false
      if (filter === 'waitlist' && r.status !== 'waitlist') return false
      if (filter === 'checked' && !r.checked_in_at) return false
      if (filter === 'refund' && r.status !== 'refunded') return false
      if (q && !`${r.name} ${r.email} ${r.phone ?? ''} ${r.discord ?? ''} ${plainText(r.staff_note)}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [regs, query, filter])

  const categories = useMemo(
    () =>
      (project.reg_questions ?? [])
        .filter((q) => q.type === 'select')
        .map((q) => ({ id: q.id, label: q.label, groups: questionGroups(q, regs) })),
    [project.reg_questions, regs],
  )
  const shown = useMemo(() => {
    const active = categories.flatMap((c) => {
      const g = c.groups.find((x) => x.key === groupFilter[c.id])
      return g ? [{ id: c.id, match: g.match }] : []
    })
    return listed.filter((r) => active.every((a) => a.match(r.answers?.[a.id] ?? '')))
  }, [listed, categories, groupFilter])

  const saveSettings = async () => {
    const s = slug.trim().toLowerCase()
    if (enabled && !s) return toast('開放報名前請先設定網址代稱', 'error')
    if (s && !/^[a-z0-9][a-z0-9-]{1,48}$/.test(s))
      return toast('網址代稱只能用小寫英文、數字和 -，至少 2 個字', 'error')
    if (enabled && !tickets.some((t) => t.active)) return toast('請先新增至少一種票種', 'error')
    if (enabled && payMethod === 'transfer' && !transferInfo.trim() && tickets.some((t) => t.active && t.price > 0))
      return toast('請填寫匯款帳戶，報名者才知道要匯到哪裡', 'error')
    const qs = questions
      .map((q) => ({
        ...q,
        label: q.label.trim(),
        options: q.type === 'select' ? (q.options ?? []).map((o) => o.trim()).filter(Boolean) : undefined,
      }))
      .filter((q) => q.label)
    if (qs.some((q) => q.type === 'select' && !q.options?.length)) return toast('選擇題請至少填一個選項', 'error')
    const { error } = await supabase
      .from('projects')
      .update({
        reg_enabled: enabled,
        reg_slug: s || null,
        reg_deadline: deadline ? new Date(deadline).toISOString() : null,
        reg_intro: intro.trim() || null,
        reg_notice: notice.trim() || null,
        reg_account_id: accountId || null,
        reg_waitlist: waitlist,
        // 沒改就不送，還沒執行 0101 時其他設定照樣能存
        ...(regOpen !== (project.reg_open ?? false) ? { reg_open: regOpen } : {}),
        reg_refund_policy: refundPolicy.trim() || null,
        reg_questions: qs,
        reg_offline_pay: offlinePay,
        reg_offline_days: offlineDays,
        reg_pay_method: payMethod,
        reg_transfer_info: transferInfo.trim() || null,
      })
      .eq('id', project.id)
    if (error)
      return toast(
        error.code === '23505'
          ? '這個網址代稱已經被其他活動使用'
          : error.code === 'PGRST204' && error.message.includes('reg_open')
            ? '請先在 Supabase 執行 0101_guest_reg 的 SQL。'
            : error.message,
        'error',
      )
    toast('已儲存報名設定')
    onProjectSaved()
  }

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text)
    toast('已複製連結')
  }

  const checkIn = async (r: Registration, undo = false) => {
    const { error } = await supabase.rpc('check_in', { p_token: r.ticket_token, p_undo: undo })
    if (error) return toast(error.message, 'error')
    toast(undo ? `已取消 ${r.name} 的報到` : `${r.name} 報到完成`)
    void load()
  }

  // 面板開著時改了名稱、金額或方案（自己或其他夥伴），面板上的按鈕與金額也要跟著更新
  useEffect(() => {
    setOpenReg((o) => {
      const r = o && regs.find((x) => x.id === o.id)
      return o && r
        ? { ...o, name: r.name, amount: r.amount, status: r.status, paid_at: r.paid_at, txn_id: r.txn_id, answers: r.answers }
        : o
    })
  }, [regs])

  const confirmTransfer = async (r: Registration) => {
    // 要收錢的先選存進哪個帳戶
    if (r.amount) return setConfirming(r)
    const ok = await confirm({
      title: `${r.name} 不收費，直接完成報名？`,
      body: '確認後報名成功，不會記帳。',
      okLabel: '確認報名',
    })
    if (!ok) return
    const { error } = await supabase.rpc('confirm_transfer', { p_id: r.id })
    if (error) return toast(error.message, 'error')
    setOpenReg(null)
    toast(`${r.name} 報名成功`)
    void load()
  }

  const promote = async (r: Registration) => {
    const ok = await confirm({
      title: `讓 ${r.name} 遞補？`,
      body: r.amount
        ? '會保留名額 48 小時讓對方付款。請把票券連結傳給對方（Email 或 Discord），對方打開就能付款。'
        : '免費票會直接完成報名。',
      okLabel: '遞補',
    })
    if (!ok) return
    const { data, error } = await supabase.rpc('promote_waitlist', { p_id: r.id })
    if (error) return toast(error.message, 'error')
    const res = data as { token: string; status: string }
    if (res.status === 'pending') {
      await navigator.clipboard.writeText(ticketUrl(res.token)).catch(() => undefined)
      toast(`已遞補 ${r.name}，票券連結已複製，請傳給對方付款`)
    } else toast(`已遞補 ${r.name}`)
    setOpenReg(null)
    void load()
  }

  const setStatus = async (r: Registration, status: RegStatus, label: string) => {
    const ok = await confirm({
      title: `將 ${r.name} 的報名${label}？`,
      body:
        status === 'refunded'
          ? '這只會更新名單狀態，實際退款請到綠界廠商後台操作，並在記帳補一筆支出。'
          : '名額會釋出給其他人。',
      danger: true,
      okLabel: label,
    })
    if (!ok) return
    const { error } = await supabase.from('registrations').update({ status }).eq('id', r.id)
    if (error) return toast(error.message, 'error')
    setOpenReg(null)
    toast(`已${label}`)
    void load()
  }

  /** 每筆報名費收入目前存在哪個帳戶：收支 ID → 帳戶 ID */
  const txnAccount = useMemo(
    () => new Map(txns.filter((t) => t.kind === 'income').map((t) => [t.id, t.account_id])),
    [txns],
  )
  const incomeAccountName = (r: Registration) => {
    const id = r.txn_id ? txnAccount.get(r.txn_id) : null
    return accounts.find((a) => a.id === id)?.name ?? ''
  }

  const exportCsv = () => {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`
    const lines = [
      [
        '報名時間',
        '暱稱',
        'Email',
        '手機',
        'Discord 名稱',
        '票種',
        '金額',
        '狀態',
        '付款時間',
        '收入帳戶',
        '報到時間',
        '備註',
        '夥伴備註',
        '綠界交易編號',
        '匯款末五碼',
        '折扣碼',
        '折抵',
        '退費金額',
        '退費方式',
        '退費狀態',
        '發票',
        ...(project.reg_questions ?? []).map((q) => q.label),
      ].join(','),
      ...shown.map((r) =>
        [
          new Date(r.created_at).toLocaleString('zh-TW', { hour12: false }),
          r.name,
          r.email,
          r.phone ?? '',
          r.discord ?? '',
          r.ticket_name,
          String(r.amount),
          regBadge(r).label,
          r.paid_at ? new Date(r.paid_at).toLocaleString('zh-TW', { hour12: false }) : '',
          incomeAccountName(r),
          r.checked_in_at ? new Date(r.checked_in_at).toLocaleString('zh-TW', { hour12: false }) : '',
          r.note ?? '',
          plainText(r.staff_note),
          r.payment?.TradeNo ?? '',
          r.transfer_last5 ?? '',
          r.discount_code ?? '',
          r.discount_amount ? String(r.discount_amount) : '',
          r.refund_amount != null ? String(r.refund_amount) : '',
          r.refund_method ? refundMethods[r.refund_method] : '',
          r.refund_status === 'pending' ? '待匯回' : r.refund_status === 'done' ? '已退款' : '',
          r.amount ? invoiceLabel(r.invoice) : '',
          ...(project.reg_questions ?? []).map((q) => r.answers?.[q.id] ?? ''),
        ]
          .map(esc)
          .join(','),
      ),
    ]
    const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${project.name}_報名名單.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const publicUrl = project.reg_slug ? eventUrl(project.reg_slug) : null

  return (
    <div className="reg-tab">
      <div className="stats">
        <div className="stat">
          <small>報名人數</small>
          <strong>
            {valid.length}
            {regCount.capacity ? ` / ${regCount.capacity}` : ''} 人
          </strong>
          <RegMeter count={regCount} />
          <span className="muted">{regCountNote(regCount)}</span>
        </div>
        <div className="stat">
          <small>報名收入</small>
          <strong className="pos">{twd(revenue)}</strong>
          <span className="muted">已自動記入收支</span>
        </div>
        <div className="stat">
          <small>已報到</small>
          <strong>
            {checked}/{valid.length}
          </strong>
          <div className="meter-track">
            <div
              className="meter-fill done"
              style={{ width: `${valid.length ? (checked / valid.length) * 100 : 0}%` }}
            />
          </div>
        </div>
      </div>

      <div className="project-cols">
        <div className="panel settings-block">
          <div className="settings-row">
            <div className="settings-text">
              <strong>開放報名</strong>
              <small className="muted">
                {project.reg_enabled ? '報名頁公開中，任何人都能報名' : '關閉時報名頁不會公開'}
              </small>
            </div>
            <label className="switch">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              <span />
            </label>
          </div>
          <div className="props">
            <span className="prop-label">網址代稱</span>
            <input
              placeholder="例：gamejam-2027"
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
            />
            <span className="prop-label">報名截止</span>
            <input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
            <span className="prop-label">收入存入</span>
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              <option value="">預設（第一個帳戶）</option>
              {accounts
                .filter((a) => !a.archived)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </div>
          <span className="prop-label">活動介紹（顯示在報名頁）</span>
          <textarea
            rows={5}
            placeholder="活動內容、流程、費用包含哪些、注意事項…"
            value={intro}
            onChange={(e) => setIntro(e.target.value)}
          />
          <MdPreview text={intro} />
          <span className="prop-label">重要資訊（顯示在報名者的「我的報名」和票券，一行一項）</span>
          <textarea
            rows={4}
            placeholder={'例：18:00 準時入場\n請攜帶身分證件'}
            value={notice}
            onChange={(e) => setNotice(e.target.value)}
          />
          <MdPreview text={notice} />
          <div className="settings-row">
            <div className="settings-text">
              <strong>免登入報名</strong>
              <small className="muted">
                沒有 Discord 的人也能直接報名，要填手機，同一個手機或 Email 只能報一次。無法確認是誰，可能有人亂填，適合對外公開的活動。
                {payMethod === 'transfer' && '打開後，任何人都看得到匯款帳戶。'}
              </small>
            </div>
            <label className="switch">
              <input type="checkbox" aria-label="免登入報名" checked={regOpen} onChange={(e) => setRegOpen(e.target.checked)} />
              <span />
            </label>
          </div>
          <div className="settings-row">
            <div className="settings-text">
              <strong>額滿後開放候補</strong>
              <small className="muted">票種額滿時可以登記候補，有人取消後由夥伴按「遞補」通知付款</small>
            </div>
            <label className="switch">
              <input type="checkbox" checked={waitlist} onChange={(e) => setWaitlist(e.target.checked)} />
              <span />
            </label>
          </div>
          <span className="prop-label">付費票的收款方式</span>
          <div className="seg">
            <button type="button" className={payMethod === 'ecpay' ? 'on' : ''} onClick={() => setPayMethod('ecpay')}>
              綠界線上付款
            </button>
            <button
              type="button"
              className={payMethod === 'transfer' ? 'on' : ''}
              onClick={() => setPayMethod('transfer')}
            >
              銀行轉帳
            </button>
          </div>
          {payMethod === 'transfer' && (
            <>
              <small className="muted">
                報名者先匯款、填帳號末 5 碼才能送出，你在名單按「確認收款」後才算報名成功。帳戶會公開顯示在報名頁。
              </small>
              <textarea
                rows={3}
                aria-label="匯款帳戶"
                placeholder={'銀行：\n帳號：\n戶名：'}
                value={transferInfo}
                onChange={(e) => setTransferInfo(e.target.value)}
              />
            </>
          )}
          {payMethod === 'ecpay' && (
            <div className="settings-row">
              <div className="settings-text">
                <strong>開放 ATM 轉帳與超商代碼</strong>
                <small className="muted">
                  沒有信用卡的人也能報名，名額會保留到繳費期限。退費要由你自己匯回（平台會記錄）。
                </small>
              </div>
              <label className="switch">
                <input type="checkbox" checked={offlinePay} onChange={(e) => setOfflinePay(e.target.checked)} />
                <span />
              </label>
            </div>
          )}
          {payMethod === 'ecpay' && offlinePay && (
            <div className="props">
              <span className="prop-label">繳費期限</span>
              <select value={offlineDays} onChange={(e) => setOfflineDays(Number(e.target.value))}>
                {[1, 2, 3, 5, 7].map((d) => (
                  <option key={d} value={d}>
                    取號後 {d} 天內
                  </option>
                ))}
              </select>
            </div>
          )}
          <span className="prop-label">報名問題（暱稱、Email、手機以外想問的；Discord 名稱會自動保存）</span>
          <QuestionsEditor value={questions} onChange={setQuestions} />
          <span className="prop-label">退費規定（顯示在報名頁，報名者要勾選同意）</span>
          <textarea
            rows={3}
            placeholder="例：活動 14 天前取消全額退費，7 天前退 50%，之後恕不退費。"
            value={refundPolicy}
            onChange={(e) => setRefundPolicy(e.target.value)}
          />
          <MdPreview text={refundPolicy} />
          <div className="row-left wrap">
            <button onClick={saveSettings} disabled={!dirty}>
              儲存報名設定
            </button>
            {publicUrl && project.reg_enabled && (
              <>
                <button className="ghost" onClick={() => copy(publicUrl)}>
                  <Copy size={14} /> 複製報名連結
                </button>
                <a className="ghost button-like" href={publicUrl} target="_blank" rel="noreferrer">
                  <ExternalLink size={14} /> 開啟報名頁
                </a>
              </>
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h3>票種</h3>
            <button
              className="ghost small"
              onClick={() => setEditingTicket({ price: 0, active: true, sort: tickets.length })}
            >
              <Plus size={14} /> 新增票種
            </button>
          </div>
          {loaded && tickets.length === 0 && (
            <div className="empty-state small">還沒有票種，例如「早鳥票 NT$ 1,800，限 20 位」</div>
          )}
          <ul className="ticket-list">
            {tickets.map((t) => (
              <li key={t.id} className={t.active ? '' : 'inactive'} onClick={() => setEditingTicket(t)}>
                <Ticket size={16} className="muted" />
                <div className="ticket-list-text">
                  <strong>
                    {t.name} {!t.active && <span className="tag">停售</span>}
                  </strong>
                  <small className="muted">
                    已報名 {soldBy(t.id)}
                    {t.capacity ? ` / ${t.capacity}` : ''} 位{saleText(t)}
                  </small>
                </div>
                <strong>{t.price ? twd(t.price) : '免費'}</strong>
                <Pencil size={14} className="muted" />
              </li>
            ))}
          </ul>

          <div className="panel-head codes-head">
            <h3>折扣碼</h3>
            <button
              className="ghost small"
              onClick={() => setEditingCode({ kind: 'amount', active: true, ticket_ids: [] })}
            >
              <Plus size={14} /> 新增折扣碼
            </button>
          </div>
          {loaded && codes.length === 0 && (
            <div className="empty-state small">例如「NIGHT100」折 100 元、「FRIEND20」打 8 折，可限制次數與期限</div>
          )}
          <ul className="ticket-list">
            {codes.map((c) => {
              const expired = c.expires_at && new Date(c.expires_at) < new Date()
              return (
                <li key={c.id} className={c.active && !expired ? '' : 'inactive'} onClick={() => setEditingCode(c)}>
                  <Percent size={16} className="muted" />
                  <div className="ticket-list-text">
                    <strong>
                      <code>{c.code}</code> {!c.active && <span className="tag">停用</span>}
                      {expired && <span className="tag">已過期</span>}
                    </strong>
                    <small className="muted">
                      已使用 {codeUses[c.code] ?? 0}
                      {c.max_uses ? ` / ${c.max_uses}` : ''} 次
                      {c.expires_at && `・${new Date(c.expires_at).toLocaleDateString('zh-TW')} 到期`}
                      {c.ticket_ids.length > 0 && `・限 ${c.ticket_ids.length} 種票`}
                    </small>
                  </div>
                  <strong>{c.kind === 'percent' ? `${c.value}% off` : `-${twd(c.value)}`}</strong>
                  <Pencil size={14} className="muted" />
                </li>
              )
            })}
          </ul>
        </div>
      </div>

      <div className="section-head">
        <h3>報名名單</h3>
        <div className="row-left wrap">
          <button className="ghost small" onClick={() => setLinking(true)}>
            <Link2 size={14} /> 幫成員產生連結
          </button>
          <button className="ghost small" onClick={exportCsv} disabled={!shown.length}>
            <Download size={14} /> 匯出 CSV
          </button>
          <button className="small" onClick={() => setScanning(true)}>
            <ScanLine size={14} /> 掃碼報到
          </button>
        </div>
      </div>
      <div className="toolbar">
        <div className="seg">
          {(
            [
              ['valid', `已報名 ${valid.length}`],
              ['pending', `付款中 ${pendingCount}`],
              ...(waitCount || project.reg_waitlist ? [['waitlist', `候補 ${waitCount}`] as const] : []),
              ['checked', `已報到 ${checked}`],
              ...(refundCount
                ? [
                    [
                      'refund',
                      refundPending ? `退費 ${refundCount}（${refundPending} 待匯回）` : `退費 ${refundCount}`,
                    ] as const,
                  ]
                : []),
              ['all', '全部'],
            ] as const
          ).map(([k, label]) => (
            <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
              {label}
            </button>
          ))}
        </div>
        <label className="search">
          <Search size={15} />
          <input placeholder="搜尋暱稱、Discord、Email、手機…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>

      {regs.length > 0 &&
        categories.map((c) => (
          <div key={c.id} className="reg-groups" role="group" aria-label={c.label}>
            <span className="muted small-text">{c.label}</span>
            <div className="chips">
              {[{ key: '', label: '全部', match: () => true }, ...c.groups].map((g) => (
                <button
                  type="button"
                  key={g.key}
                  className={`chip-btn ${(groupFilter[c.id] ?? '') === g.key ? 'on' : ''}`}
                  aria-pressed={(groupFilter[c.id] ?? '') === g.key}
                  onClick={() => setGroupFilter((f) => ({ ...f, [c.id]: g.key }))}
                >
                  {g.label} {listed.filter((r) => g.match(r.answers?.[c.id] ?? '')).length}
                </button>
              ))}
            </div>
          </div>
        ))}

      <div className="table-panel">
        <table className="regs rtable">
          <thead>
            <tr>
              <th>報名者</th>
              <th>票種</th>
              <th>狀態</th>
              <th className="num">金額</th>
              <th style={{ width: 150 }}>報到</th>
            </tr>
          </thead>
          <tbody>
            {loaded && shown.length === 0 && (
              <tr>
                <td colSpan={5}>
                  <div className="empty-state small">
                    {regs.length
                      ? '沒有符合的報名'
                      : project.reg_enabled
                        ? '還沒有人報名'
                        : '開放報名後，名單會出現在這裡'}
                  </div>
                </td>
              </tr>
            )}
            {shown.map((r) => {
              const st = regBadge(r)
              const ok = r.status === 'paid' || r.status === 'free'
              return (
                <tr key={r.id} className="clickable" onClick={() => setOpenReg(r)}>
                  <td>
                    <div className="reg-who">
                      <strong>{r.name}</strong>
                      {r.discord && <small>Discord：{r.discord}</small>}
                      {r.reg_via && <small>{r.reg_via === 'open' ? '免登入報名' : '沒有 Discord，用夥伴給的連結'}</small>}
                      <small className="muted">{r.email}</small>
                      {categories.some((c) => r.answers?.[c.id]) && (
                        <small className="reg-answers">
                          {categories.map((c) => r.answers?.[c.id]).filter(Boolean).join('・')}
                        </small>
                      )}
                      {r.staff_note && (
                        <small className="reg-note-line" title={plainText(r.staff_note)}>
                          <MentionText inline text={r.staff_note.replace(/\n+/g, ' ')} members={members} onTagClick={null} />
                        </small>
                      )}
                    </div>
                  </td>
                  <td>{r.ticket_name}</td>
                  <td>
                    <span className={`tag ${st.tone}`}>{st.label}</span>
                  </td>
                  <td className="num">
                    {r.amount ? r.amount.toLocaleString('zh-TW') : '免費'}
                    {r.discount_code && <small className="muted code-used"> {r.discount_code}</small>}
                    {(r.transfer_proofs?.length ?? 0) > 0 && (
                      <small className="muted reg-proofs" title="已上傳匯款紀錄">
                        <Paperclip size={12} /> 匯款紀錄 {r.transfer_proofs!.length}
                      </small>
                    )}
                    {r.txn_id && txnAccount.has(r.txn_id) && (
                      <div className="reg-account" onClick={(e) => e.stopPropagation()}>
                        <RegAccount
                          reg={r}
                          current={txnAccount.get(r.txn_id) ?? null}
                          accounts={accounts}
                          onChanged={onTxnsChanged}
                        />
                      </div>
                    )}
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    {r.status === 'waitlist' && (
                      <button className="ghost small" onClick={() => promote(r)}>
                        遞補
                      </button>
                    )}
                    {r.status === 'pending' && r.pay_via === 'transfer' && (
                      <button className="ghost small" onClick={() => confirmTransfer(r)}>
                        {r.amount ? '確認收款' : '確認報名'}
                      </button>
                    )}
                    {ok &&
                      (r.checked_in_at ? (
                        <span className="pos small-text checked-at">
                          <UserCheck size={14} />{' '}
                          {new Date(r.checked_in_at).toLocaleTimeString('zh-TW', {
                            hour12: false,
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      ) : (
                        <button className="ghost small" onClick={() => checkIn(r)}>
                          報到
                        </button>
                      ))}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {editingTicket && (
        <TicketDrawer
          ticket={editingTicket}
          projectId={project.id}
          sold={editingTicket.id ? soldBy(editingTicket.id) : 0}
          hasRegs={Boolean(editingTicket.id && regs.some((r) => r.ticket_type_id === editingTicket.id))}
          onClose={() => setEditingTicket(null)}
          onSaved={(msg) => {
            setEditingTicket(null)
            toast(msg)
            void load()
          }}
        />
      )}

      {openReg && (
        <Drawer title="報名資料" onClose={() => setOpenReg(null)}>
          <div className="reg-detail">
            <h2>{openReg.name}</h2>
            <span className={`tag ${regBadge(openReg).tone}`}>{regBadge(openReg).label}</span>
            <dl className="kv">
              <dt>票種</dt>
              <dd>
                {openReg.ticket_name}（{openReg.amount ? twd(openReg.amount) : '免費'}）
              </dd>
              {openReg.txn_id && txnAccount.has(openReg.txn_id) && (
                <>
                  <dt>收入帳戶</dt>
                  <dd>
                    <RegAccount
                      reg={openReg}
                      current={txnAccount.get(openReg.txn_id) ?? null}
                      accounts={accounts}
                      onChanged={onTxnsChanged}
                    />
                  </dd>
                </>
              )}
              <dt>Email</dt>
              <dd>
                <a href={`mailto:${openReg.email}`}>{openReg.email}</a>
              </dd>
              <dt>手機</dt>
              <dd>{openReg.phone ? <a href={`tel:${openReg.phone}`}>{openReg.phone}</a> : '—'}</dd>
              <dt>Discord 名稱</dt>
              <dd>
                <DiscordLink key={openReg.id} reg={openReg} />
              </dd>
              <dt>報名者備註</dt>
              <dd>{openReg.note ? <MentionText text={openReg.note} onTagClick={null} /> : '—'}</dd>
              {(project.reg_questions ?? []).map((q) => (
                <Fragment key={q.id}>
                  <dt>{q.label}</dt>
                  <dd>{openReg.answers?.[q.id] ? <MentionText text={openReg.answers[q.id]} onTagClick={null} /> : '—'}</dd>
                </Fragment>
              ))}
              {openReg.discount_code && (
                <>
                  <dt>折扣碼</dt>
                  <dd>
                    <code>{openReg.discount_code}</code>（折抵 {twd(openReg.discount_amount ?? 0)}）
                  </dd>
                </>
              )}
              {openReg.pay_via === 'transfer' && (
                <>
                  <dt>匯款末 5 碼</dt>
                  <dd>
                    {openReg.transfer_last5 ?? '尚未回報'}
                    {openReg.transfer_reported_at && `（${fmtDate(openReg.transfer_reported_at)} 回報）`}
                  </dd>
                </>
              )}
              {openReg.hold_until && !openReg.transfer_reported_at && openReg.status === 'pending' && (
                <>
                  <dt>付款期限</dt>
                  <dd>
                    {new Date(openReg.hold_until).toLocaleString('zh-TW', { hour12: false })}
                    {openReg.pay_via === 'transfer' ? '（匯款）' : openReg.pay_info ? '（ATM／超商）' : '（候補遞補）'}
                  </dd>
                </>
              )}
              <dt>報名時間</dt>
              <dd>{new Date(openReg.created_at).toLocaleString('zh-TW', { hour12: false })}</dd>
              {openReg.paid_at && (
                <>
                  <dt>付款時間</dt>
                  <dd>{new Date(openReg.paid_at).toLocaleString('zh-TW', { hour12: false })}</dd>
                  {openReg.payment && (
                    <>
                      <dt>綠界交易</dt>
                      <dd>
                        {openReg.payment.TradeNo ?? '—'} · {openReg.payment.PaymentType ?? ''}
                      </dd>
                    </>
                  )}
                </>
              )}
              <dt>報到</dt>
              <dd>
                {openReg.checked_in_at
                  ? new Date(openReg.checked_in_at).toLocaleString('zh-TW', { hour12: false })
                  : '尚未報到'}
              </dd>
            </dl>
            <RegEdit key={`edit-${openReg.id}`} reg={openReg} questions={project.reg_questions ?? []} onChanged={load} />
            {openReg.pay_via === 'transfer' && (
              <TransferProofs key={`proofs-${openReg.id}`} reg={openReg} isAdmin={isAdmin} onChanged={load} />
            )}
            <RegNote key={`note-${openReg.id}`} reg={openReg} members={members} isAdmin={isAdmin} onChanged={load} />
            <div className="row-left wrap">
              <button className="ghost small" onClick={() => copy(ticketUrl(openReg.ticket_token))}>
                <Copy size={14} /> 複製票券連結
              </button>
              {openReg.checked_in_at && (
                <button className="ghost small" onClick={() => checkIn(openReg, true).then(() => setOpenReg(null))}>
                  取消報到
                </button>
              )}
              {openReg.status === 'pending' && openReg.pay_via === 'transfer' && (
                <button className="small" onClick={() => confirmTransfer(openReg)}>
                  {openReg.amount ? '確認收款' : '確認報名'}
                </button>
              )}
              {openReg.status === 'waitlist' && (
                <button className="small" onClick={() => promote(openReg)}>
                  遞補
                </button>
              )}
              {['paid', 'free', 'pending', 'waitlist'].includes(openReg.status) && (
                <button className="ghost small danger" onClick={() => setStatus(openReg, 'cancelled', '取消')}>
                  取消報名
                </button>
              )}
            </div>
            <RegPayment
              key={openReg.id}
              reg={openReg}
              accounts={accounts}
              isAdmin={isAdmin}
              onChanged={() => {
                setOpenReg(null)
                void load()
              }}
            />
          </div>
        </Drawer>
      )}

      {confirming && (
        <ConfirmTransfer
          reg={confirming}
          accounts={accounts}
          defaultAccount={project.reg_account_id}
          onClose={() => setConfirming(null)}
          onDone={() => {
            setConfirming(null)
            setOpenReg(null)
            void load()
            void onTxnsChanged()
          }}
        />
      )}

      {editingCode && (
        <CodeDrawer
          code={editingCode}
          projectId={project.id}
          tickets={tickets}
          used={editingCode.code ? (codeUses[editingCode.code] ?? 0) : 0}
          onClose={() => setEditingCode(null)}
          onSaved={(msg) => {
            setEditingCode(null)
            toast(msg)
            void load()
          }}
        />
      )}

      {linking && <RegLinkDrawer project={project} onClose={() => setLinking(false)} />}
      {scanning && <CheckInScanner projectId={project.id} onClose={() => setScanning(false)} onDone={load} />}
    </div>
  )
}

function TicketDrawer({
  ticket,
  projectId,
  sold,
  hasRegs,
  onClose,
  onSaved,
}: {
  ticket: Partial<TicketType>
  projectId: string
  sold: number
  hasRegs: boolean
  onClose: () => void
  onSaved: (msg: string) => void
}) {
  const { confirm } = useUI()
  const [name, setName] = useState(ticket.name ?? '')
  const [price, setPrice] = useState(ticket.price ? String(ticket.price) : '')
  const [capacity, setCapacity] = useState(ticket.capacity ? String(ticket.capacity) : '')
  const [desc, setDesc] = useState(ticket.description ?? '')
  const [active, setActive] = useState(ticket.active ?? true)
  const [saleFrom, setSaleFrom] = useState(toLocalInput(ticket.sale_starts_at ?? null))
  const [saleTo, setSaleTo] = useState(toLocalInput(ticket.sale_ends_at ?? null))
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    if (!name.trim()) return setError('請輸入票種名稱')
    const cap = capacity ? Number(capacity) : null
    if (cap != null && cap < sold) return setError(`名額不能少於已報名的 ${sold} 位`)
    if (saleFrom && saleTo && saleTo <= saleFrom) return setError('停售時間要晚於開賣時間')
    const row = {
      project_id: projectId,
      name: name.trim(),
      price: Number(price) || 0,
      capacity: cap,
      description: desc.trim() || null,
      active,
      sort: ticket.sort ?? 0,
      sale_starts_at: saleFrom ? new Date(saleFrom).toISOString() : null,
      sale_ends_at: saleTo ? new Date(saleTo).toISOString() : null,
    }
    const { error } = ticket.id
      ? await supabase.from('ticket_types').update(row).eq('id', ticket.id)
      : await supabase.from('ticket_types').insert(row)
    if (error) return setError(error.message)
    onSaved(ticket.id ? '已更新票種' : '已新增票種')
  }

  const remove = async () => {
    const ok = await confirm({ title: `刪除「${name}」？`, body: '刪除後無法復原。', danger: true, okLabel: '刪除' })
    if (!ok || !ticket.id) return
    const { error } = await supabase.from('ticket_types').delete().eq('id', ticket.id)
    if (error) return setError(error.message)
    onSaved('已刪除票種')
  }

  return (
    <Drawer
      title={ticket.id ? '編輯票種' : '新增票種'}
      onClose={onClose}
      footer={
        <>
          {ticket.id && !hasRegs && (
            <button className="ghost danger" onClick={remove}>
              刪除
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button className="ghost" onClick={onClose}>
            取消
          </button>
          <button onClick={save}>儲存</button>
        </>
      }
    >
      <div className="props">
        <span className="prop-label">名稱</span>
        <input autoFocus placeholder="例：早鳥票" value={name} onChange={(e) => setName(e.target.value)} />
        <span className="prop-label">價格</span>
        <input
          inputMode="numeric"
          placeholder="0 代表免費"
          value={price}
          disabled={hasRegs}
          onChange={(e) => setPrice(e.target.value.replace(/[^\d]/g, ''))}
        />
        <span className="prop-label">名額</span>
        <input
          inputMode="numeric"
          placeholder="留空代表不限"
          value={capacity}
          onChange={(e) => setCapacity(e.target.value.replace(/[^\d]/g, ''))}
        />
        <span className="prop-label">開賣時間</span>
        <input type="datetime-local" value={saleFrom} onChange={(e) => setSaleFrom(e.target.value)} />
        <span className="prop-label">停售時間</span>
        <input type="datetime-local" value={saleTo} onChange={(e) => setSaleTo(e.target.value)} />
        <span className="prop-label">販售中</span>
        <label className="switch">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          <span />
        </label>
      </div>
      <p className="muted small-text">
        早鳥票：設定「停售時間」，時間到自動停賣；再建一張一般票，設定同一時間「開賣」。留空代表不限。
      </p>
      {hasRegs && <p className="muted small-text">已經有人報名，價格不能再修改；可以停售後新增另一種票。</p>}
      <span className="prop-label">說明</span>
      <textarea
        rows={3}
        placeholder="例：12/31 前報名、含兩晚住宿與早餐"
        value={desc}
        onChange={(e) => setDesc(e.target.value)}
      />
      <MdPreview text={desc} />
      {error && <p className="error">{error}</p>}
    </Drawer>
  )
}

/* ---------- 自訂報名問題 ---------- */

const questionTypes: { value: RegQuestion['type']; label: string }[] = [
  { value: 'text', label: '簡答' },
  { value: 'textarea', label: '詳答' },
  { value: 'select', label: '單選' },
]

function QuestionsEditor({ value, onChange }: { value: RegQuestion[]; onChange: (v: RegQuestion[]) => void }) {
  const set = (i: number, patch: Partial<RegQuestion>) =>
    onChange(value.map((q, j) => (j === i ? { ...q, ...patch } : q)))
  const move = (i: number, d: number) => {
    const next = [...value]
    const [q] = next.splice(i, 1)
    next.splice(i + d, 0, q)
    onChange(next)
  }
  return (
    <div className="questions">
      {value.map((q, i) => (
        <div key={q.id} className="question">
          <div className="question-row">
            <input
              placeholder={`問題 ${i + 1}，例：飲食習慣`}
              value={q.label}
              maxLength={80}
              onChange={(e) => set(i, { label: e.target.value })}
            />
            <select value={q.type} onChange={(e) => set(i, { type: e.target.value as RegQuestion['type'] })}>
              {questionTypes.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <label className="check small-text">
              <input
                type="checkbox"
                checked={q.required ?? false}
                onChange={(e) => set(i, { required: e.target.checked })}
              />
              必填
            </label>
            <button type="button" className="icon-btn" aria-label="上移" disabled={i === 0} onClick={() => move(i, -1)}>
              <ArrowUp size={14} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="下移"
              disabled={i === value.length - 1}
              onClick={() => move(i, 1)}
            >
              <ArrowDown size={14} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="刪除問題"
              onClick={() => onChange(value.filter((_, j) => j !== i))}
            >
              <Trash2 size={14} />
            </button>
          </div>
          {q.type === 'select' && (
            <input
              placeholder="選項，用逗號分開，例：葷食, 素食, 不吃牛"
              value={(q.options ?? []).join(', ')}
              onChange={(e) => set(i, { options: e.target.value.split(/[,，、]/).map((o) => o.trimStart()) })}
            />
          )}
        </div>
      ))}
      <button
        type="button"
        className="ghost small"
        onClick={() => onChange([...value, { id: crypto.randomUUID().slice(0, 8), label: '', type: 'text' }])}
      >
        <Plus size={14} /> 新增問題
      </button>
    </div>
  )
}

/* ---------- 折扣碼 ---------- */

function CodeDrawer({
  code,
  projectId,
  tickets,
  used,
  onClose,
  onSaved,
}: {
  code: Partial<DiscountCode>
  projectId: string
  tickets: TicketType[]
  used: number
  onClose: () => void
  onSaved: (msg: string) => void
}) {
  const { confirm } = useUI()
  const [text, setText] = useState(code.code ?? '')
  const [kind, setKind] = useState<DiscountCode['kind']>(code.kind ?? 'amount')
  const [value, setValue] = useState(code.value ? String(code.value) : '')
  const [maxUses, setMaxUses] = useState(code.max_uses ? String(code.max_uses) : '')
  const [expires, setExpires] = useState(toLocalInput(code.expires_at ?? null))
  const [ticketIds, setTicketIds] = useState<string[]>(code.ticket_ids ?? [])
  const [active, setActive] = useState(code.active ?? true)
  const [note, setNote] = useState(code.note ?? '')
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    const c = text.trim().toUpperCase()
    if (!/^[A-Z0-9_-]{3,30}$/.test(c)) return setError('折扣碼用英文、數字、- 或 _，3 到 30 個字')
    const v = Number(value)
    if (!v || v < 1) return setError('請輸入折扣')
    if (kind === 'percent' && v > 100) return setError('百分比不能超過 100')
    const row = {
      project_id: projectId,
      code: c,
      kind,
      value: Math.round(v),
      max_uses: maxUses ? Number(maxUses) : null,
      expires_at: expires ? new Date(expires).toISOString() : null,
      ticket_ids: ticketIds,
      active,
      note: note.trim() || null,
    }
    const { error } = code.id
      ? await supabase.from('discount_codes').update(row).eq('id', code.id)
      : await supabase.from('discount_codes').insert(row)
    if (error) return setError(error.code === '23505' ? '這個折扣碼已經存在' : error.message)
    onSaved(code.id ? '已更新折扣碼' : '已新增折扣碼')
  }

  const remove = async () => {
    const ok = await confirm({ title: `刪除折扣碼 ${code.code}？`, danger: true, okLabel: '刪除' })
    if (!ok || !code.id) return
    const { error } = await supabase.from('discount_codes').delete().eq('id', code.id)
    if (error) return setError(error.message)
    onSaved('已刪除折扣碼')
  }

  return (
    <Drawer
      title={code.id ? '編輯折扣碼' : '新增折扣碼'}
      onClose={onClose}
      footer={
        <>
          {code.id && used === 0 && (
            <button className="ghost danger" onClick={remove}>
              刪除
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button className="ghost" onClick={onClose}>
            取消
          </button>
          <button onClick={save}>儲存</button>
        </>
      }
    >
      <div className="props">
        <span className="prop-label">折扣碼</span>
        <input
          autoFocus
          placeholder="例：NIGHT100"
          value={text}
          onChange={(e) => setText(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
        />
        <span className="prop-label">折扣方式</span>
        <div className="seg">
          <button type="button" className={kind === 'amount' ? 'on' : ''} onClick={() => setKind('amount')}>
            折抵金額
          </button>
          <button type="button" className={kind === 'percent' ? 'on' : ''} onClick={() => setKind('percent')}>
            百分比
          </button>
        </div>
        <span className="prop-label">{kind === 'amount' ? '折抵（元）' : '折扣（%）'}</span>
        <input
          inputMode="numeric"
          placeholder={kind === 'amount' ? '例：100' : '例：20 代表打 8 折'}
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/[^\d]/g, ''))}
        />
        <span className="prop-label">使用上限</span>
        <input
          inputMode="numeric"
          placeholder="留空代表不限次數"
          value={maxUses}
          onChange={(e) => setMaxUses(e.target.value.replace(/[^\d]/g, ''))}
        />
        <span className="prop-label">到期時間</span>
        <input type="datetime-local" value={expires} onChange={(e) => setExpires(e.target.value)} />
        <span className="prop-label">啟用</span>
        <label className="switch">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          <span />
        </label>
      </div>
      <span className="prop-label">適用票種（都不勾＝全部適用）</span>
      <div className="chips">
        {tickets.map((t) => (
          <button
            type="button"
            key={t.id}
            className={`chip-btn ${ticketIds.includes(t.id) ? 'on' : ''}`}
            onClick={() => setTicketIds((ids) => (ids.includes(t.id) ? ids.filter((x) => x !== t.id) : [...ids, t.id]))}
          >
            {t.name}
          </button>
        ))}
      </div>
      <span className="prop-label">備註（只有夥伴看得到）</span>
      <input placeholder="例：給合作社群的優惠" value={note} onChange={(e) => setNote(e.target.value)} />
      {used > 0 && <p className="muted small-text">已經被使用 {used} 次，不能刪除，可以改成停用。</p>}
      {error && <p className="error">{error}</p>}
    </Drawer>
  )
}
