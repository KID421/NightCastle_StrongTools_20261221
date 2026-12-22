/** 活動結算報告：把報名、收支、問卷整理成數字（畫面在 pages/project/ReportTab） */
import { supabase, type BudgetLine, type Invoice, type Project, type Registration, type Transaction } from './supabase'
import { twd, ymd } from './date'
import { projectDates } from './projects'
import { categoriesOf, categoryLevels, isCategorical, isChoice, nps, numStats, questionTitle, type Question, type Survey, type SurveyResponse } from './surveys'

export interface ReportData {
  regs: Registration[]
  txns: Transaction[]
  lines: BudgetLine[]
  surveys: Survey[]
  responses: SurveyResponse[]
  invoices: Pick<Invoice, 'id' | 'status'>[]
  openTodos: number
  loansOut: number
  at: string
}

const PAGE = 1000

/** Supabase 一次最多回傳 1000 筆，分頁讀完才不會少算 */
async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const rows: T[] = []
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1)
    if (error) throw new Error(error.message)
    const got = (data as T[]) ?? []
    rows.push(...got)
    if (got.length < PAGE) return rows
  }
}

export async function loadReport(projectId: string): Promise<ReportData> {
  const [regs, txns, lines, surveys, invoices, todos, loans] = await Promise.all([
    all<Registration>((a, b) => supabase.from('registrations').select('*').eq('project_id', projectId).order('created_at').order('id').range(a, b)),
    all<Transaction>((a, b) => supabase.from('transactions').select('*').eq('project_id', projectId).order('occurred_on').order('id').range(a, b)),
    all<BudgetLine>((a, b) => supabase.from('project_budget_lines').select('*').eq('project_id', projectId).order('sort').order('id').range(a, b)),
    all<Survey>((a, b) => supabase.from('surveys').select('*').eq('project_id', projectId).neq('status', 'draft').order('created_at').order('id').range(a, b)),
    all<Pick<Invoice, 'id' | 'status'>>((a, b) => supabase.from('invoices').select('id,status').eq('project_id', projectId).order('id').range(a, b)),
    supabase.from('todos').select('id', { count: 'exact', head: true }).eq('project_id', projectId).neq('status', 'done'),
    supabase.from('equipment_loans').select('id', { count: 'exact', head: true }).eq('project_id', projectId).eq('status', 'out'),
  ])
  const failed = todos.error ?? loans.error
  if (failed) throw new Error(failed.message || '讀取待辦或器材資料失敗')
  const ids = surveys.map((s) => s.id)
  const responses = ids.length
    ? await all<SurveyResponse>((a, b) => supabase.from('survey_responses').select('*').in('survey_id', ids).order('created_at').order('id').range(a, b))
    : []
  return { regs, txns, lines, surveys, responses, invoices, openTodos: todos.count ?? 0, loansOut: loans.count ?? 0, at: new Date().toISOString() }
}

export const endedOn = (p: Pick<Project, 'starts_on' | 'ends_on'>) => p.ends_on ?? p.starts_on
export const hasEnded = (p: Project) => {
  const end = endedOn(p)
  return p.status === 'done' || p.status === 'archived' || (!!end && end < ymd(new Date()))
}

export const percent = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0)

const sum = (rows: { amount: number }[]) => rows.reduce((s, r) => s + r.amount, 0)

/** 依分類加總，金額大的在前 */
function byCategory(rows: Transaction[]) {
  const m = new Map<string, number>()
  for (const t of rows) m.set(t.category, (m.get(t.category) ?? 0) + t.amount)
  return [...m].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount)
}

export function summarize(d: ReportData) {
  const valid = d.regs.filter((r) => r.status === 'paid' || r.status === 'free')
  const arrived = valid.filter((r) => r.checked_in_at)
  const refunded = d.regs.filter((r) => r.status === 'refunded')
  const refundPending = refunded.filter((r) => r.refund_status === 'pending')

  const tickets = new Map<string, { name: string; sold: number; arrived: number; amount: number }>()
  for (const r of valid) {
    const t = tickets.get(r.ticket_name) ?? { name: r.ticket_name, sold: 0, arrived: 0, amount: 0 }
    t.sold += 1
    t.arrived += r.checked_in_at ? 1 : 0
    t.amount += r.amount
    tickets.set(r.ticket_name, t)
  }

  const incomes = d.txns.filter((t) => t.kind === 'income')
  const expenses = d.txns.filter((t) => t.kind === 'expense')
  const advances = expenses.filter((t) => t.paid_by && !t.reimbursement_id)
  const income = sum(incomes)
  const expense = sum(expenses)

  return {
    registered: valid.length,
    arrived: arrived.length,
    refunded: refunded.length,
    waitlist: d.regs.filter((r) => r.status === 'waitlist').length,
    discounted: valid.filter((r) => r.discount_amount).length,
    discountTotal: valid.reduce((s, r) => s + (r.discount_amount ?? 0), 0),
    tickets: [...tickets.values()].sort((a, b) => b.sold - a.sold),
    daily: dailyCounts(valid),
    income,
    expense,
    net: income - expense,
    incomeRows: byCategory(incomes),
    expenseRows: byCategory(expenses),
    refundPending: refundPending.length,
    refundPendingAmount: refundPending.reduce((s, r) => s + (r.refund_amount ?? 0), 0),
    advances: advances.length,
    advanceAmount: sum(advances),
    /** 已付款卻沒有對應的記帳（例如收入被刪掉） */
    unrecorded: valid.filter((r) => r.status === 'paid' && r.amount > 0 && !r.txn_id).length,
    invoiceProblems: d.invoices.filter((i) => i.status === 'failed' || i.status === 'pending').length,
    openTodos: d.openTodos,
    loansOut: d.loansOut,
    answers: d.responses.length,
  }
}
export type Summary = ReturnType<typeof summarize>

/** 每天的報名人數，中間沒人報名的日子補 0 */
function dailyCounts(regs: Registration[]) {
  if (!regs.length) return []
  const m = new Map<string, number>()
  for (const r of regs) {
    const day = ymd(new Date(r.created_at))
    m.set(day, (m.get(day) ?? 0) + 1)
  }
  const days = [...m.keys()].sort()
  const out: { day: string; n: number }[] = []
  const last = days[days.length - 1]
  for (const d = new Date(`${days[0]}T00:00:00`); ymd(d) <= last; d.setDate(d.getDate() + 1)) {
    const day = ymd(d)
    out.push({ day, n: m.get(day) ?? 0 })
  }
  return out
}

export interface Finding {
  id: string
  title: string
  answered: number
  /** 一句話結論，例如「平均 4.5 / 5」 */
  value?: string
  /** 選擇題：最多人選的幾項 */
  top?: { label: string; n: number }[]
  /** 文字題：最新的幾則回答 */
  quotes?: string[]
}

const fmt = (n: number) => String(Math.round(n * 10) / 10)

/** 一份問卷每一題的重點。Email 與日期題沒有結論可看，也避免把個資帶進報告 */
export function findings(s: Survey, rows: SurveyResponse[]): Finding[] {
  return s.questions
    .filter((q) => q.type !== 'section' && q.type !== 'email' && q.type !== 'date')
    .map((q) => finding(q, rows))
    .filter((f) => f.answered > 0)
}

function finding(q: Question, rows: SurveyResponse[]): Finding {
  const answers = rows.map((r) => r.answers[q.id]).filter((a) => a !== undefined && a !== null && a !== '' && !(Array.isArray(a) && !a.length))
  const base = { id: q.id, title: questionTitle(q), answered: answers.length }
  if (isChoice(q.type)) {
    const counts = new Map(categoryLevels(q).map((l) => [l, 0]))
    for (const a of answers) for (const c of categoriesOf(q, a)) counts.set(c, (counts.get(c) ?? 0) + 1)
    const top = [...counts].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 3)
    return { ...base, top: top.map(([label, n]) => ({ label, n })) }
  }
  if (q.type === 'short' || q.type === 'long') return { ...base, quotes: answers.slice(-3).reverse().map(String) }
  const nums = answers.map(Number).filter(Number.isFinite)
  if (q.type === 'nps') {
    const r = nps(nums)
    return { ...base, value: r ? `NPS ${r.score}` : undefined }
  }
  const mean = numStats(nums)?.mean
  if (mean === undefined) return base
  return { ...base, value: isCategorical(q) ? `平均 ${fmt(mean)} / ${q.max ?? 5}` : `平均 ${fmt(mean)}` }
}

/** 最能代表滿意度的一題：先找推薦分數，再找星等與刻度 */
export function headline(d: ReportData) {
  for (const types of [['nps'], ['rating'], ['scale']]) {
    for (const s of d.surveys) {
      const ids = new Set(s.questions.filter((q) => types.includes(q.type)).map((q) => q.id))
      const hit = findings(s, d.responses.filter((r) => r.survey_id === s.id)).find((f) => ids.has(f.id) && f.value)
      if (hit) return hit
    }
  }
  return null
}

/** 還沒收尾的事，附上可以去處理的頁面 */
export function leftovers(p: Project, s: Summary) {
  const out: { key: string; text: string; to: string; action: string }[] = []
  const reg = `/projects/${p.id}?tab=reg`
  if (s.refundPending)
    out.push({ key: 'refund', text: `${s.refundPending} 筆退費還沒匯回，共 ${twd(s.refundPendingAmount)}`, to: reg, action: '處理退費' })
  if (s.advances) out.push({ key: 'advance', text: `${s.advances} 筆代墊還沒還款，共 ${twd(s.advanceAmount)}`, to: '/ledger?tab=advances', action: '去還款' })
  if (s.unrecorded) out.push({ key: 'txn', text: `${s.unrecorded} 筆已付款的報名在記帳裡找不到收入`, to: reg, action: '看名單' })
  if (s.invoiceProblems) out.push({ key: 'invoice', text: `${s.invoiceProblems} 張電子發票還沒開立成功`, to: reg, action: '看名單' })
  if (s.loansOut) out.push({ key: 'loan', text: `${s.loansOut} 件借出的器材還沒歸還`, to: '/equipment', action: '看器材' })
  if (s.openTodos) out.push({ key: 'todo', text: `${s.openTodos} 項待辦還沒完成`, to: `/projects/${p.id}`, action: '看待辦' })
  return out
}

export const signed = (n: number) => (n < 0 ? `-${twd(-n)}` : twd(n))

/** 可以直接貼到 Discord 或 LINE 的文字摘要 */
export function reportText(p: Project, d: ReportData, s: Summary) {
  const lines = [`📊 ${p.name} 結算報告（${projectDates(p)}）`]
  if (s.registered) {
    lines.push(`🎟️ 報名 ${s.registered} 位${s.arrived ? `，報到 ${s.arrived} 位（${percent(s.arrived, s.registered)}%）` : ''}`)
  }
  if (d.txns.length) lines.push(`💰 收入 ${twd(s.income)}，支出 ${twd(s.expense)}，淨額 ${signed(s.net)}`)
  if (s.refundPendingAmount) lines.push(`　 待匯回退費 ${twd(s.refundPendingAmount)}，匯回後淨額 ${signed(s.net - s.refundPendingAmount)}`)
  for (const x of d.surveys) {
    const rows = d.responses.filter((r) => r.survey_id === x.id)
    if (!rows.length) continue
    const values = findings(x, rows).filter((f) => f.value).map((f) => `${f.title}：${f.value}`)
    lines.push([`📝 ${x.title}：${rows.length} 份回覆`, ...values.map((v) => `　・${v}`)].join('\n'))
  }
  const todo = leftovers(p, s)
  if (todo.length) lines.push(['⏳ 還沒收尾', ...todo.map((t) => `　・${t.text}`)].join('\n'))
  return lines.join('\n')
}
