import { supabase, supabaseAnonKey, supabaseUrl, type InvoiceInfo, type PayInfo, type RegStatus } from './supabase'

export const regStatuses: Record<RegStatus | 'expired', { label: string; tone: string }> = {
  pending: { label: '待付款', tone: 'warn' },
  paid: { label: '已付款', tone: 'pos' },
  free: { label: '已報名', tone: 'pos' },
  cancelled: { label: '已取消', tone: 'muted' },
  refunded: { label: '已退款', tone: 'muted' },
  waitlist: { label: '候補中', tone: 'info' },
  expired: { label: '付款逾時', tone: 'muted' },
}

/** registration_ticket() 回傳的票券資料 */
export interface TicketData {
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
  /** 0073 */
  starts_time?: string | null
  ends_time?: string | null
  location: string | null
  location_url?: string | null
  /** 重要資訊、報名頁是否開著（0064） */
  notice?: string | null
  event_page?: boolean
  /** 活動圖片（0077） */
  photos?: string[]
  color: string
  discount?: number
  pay_before?: string | null
  promoted?: boolean
  waitlist_position?: number | null
  refunded_at?: string | null
  refund_amount?: number | null
  refund_policy?: string | null
  /** 0022 */
  pay_info?: PayInfo | null
  refund_status?: 'pending' | 'done' | null
  invoice_info?: InvoiceInfo | null
  invoice?: { no: string; date: string; status: 'issued' | 'void'; random: string | null; allowance: number } | null
  invoice_enabled?: boolean
  /** 銀行轉帳待匯款時才有（0057） */
  transfer?: { info: string | null; last5: string | null; reported_at: string | null } | null
}

/** 給報名者看的狀態文字 */
export function ticketBadge(t: Pick<TicketData, 'status' | 'pay_info' | 'refund_status' | 'transfer'>) {
  if (t.status === 'pending' && t.transfer)
    return t.transfer.reported_at ? { label: '等待主辦確認匯款', tone: 'info' } : { label: '待匯款', tone: 'warn' }
  if (t.status === 'pending' && t.pay_info) return { label: '待繳費', tone: 'warn' }
  if (t.status === 'refunded' && t.refund_status === 'pending') return { label: '退費處理中', tone: 'warn' }
  return regStatuses[t.status]
}

/** 付款期限：一般報名 30 分鐘；從候補遞補的人看 hold_until */
export const payBefore = (r: { created_at: string; hold_until?: string | null }) =>
  r.hold_until ? new Date(r.hold_until).getTime() : new Date(r.created_at).getTime() + 30 * 60_000

/** 超過付款期限沒付款的報名視為逾時（名額會釋出） */
export const isExpired = (r: {
  status: string
  created_at: string
  hold_until?: string | null
  transfer_reported_at?: string | null
}) => r.status === 'pending' && !r.transfer_reported_at && Date.now() > payBefore(r)

/** 名單上顯示的狀態（加上待匯回、ATM／超商待繳費） */
export function regBadge(r: {
  status: RegStatus
  created_at: string
  hold_until?: string | null
  pay_info?: PayInfo | null
  refund_status?: string | null
  pay_via?: string
  transfer_reported_at?: string | null
}) {
  if (r.status === 'refunded' && r.refund_status === 'pending') return { label: '待匯回退款', tone: 'warn' }
  if (isExpired(r)) return regStatuses.expired
  if (r.status === 'pending' && r.pay_via === 'transfer')
    return r.transfer_reported_at ? { label: '待確認匯款', tone: 'info' } : { label: '待匯款', tone: 'warn' }
  if (r.status === 'pending' && r.pay_info)
    return { label: r.pay_info.vAccount ? '待 ATM 繳費' : '待超商繳費', tone: 'warn' }
  return regStatuses[r.status]
}

/** 網站上公開報名頁與票券頁的網址 */
export const siteBase = () => `${location.origin}${location.pathname}`
export const eventUrl = (slug: string) => `${siteBase()}#/e/${slug}`
export const ticketUrl = (token: string) => `${siteBase()}#/r/${token}`

/** 從 QR Code 內容取出票券 token */
export const tokenFrom = (text: string) =>
  text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0] ?? null

/** 向 Edge Function 取得綠界付款表單，並把瀏覽器送到綠界付款頁 */
export async function goToPayment(token: string) {
  let res: Response
  try {
    res = await fetch(`${supabaseUrl}/functions/v1/ecpay?action=checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: supabaseAnonKey },
      body: JSON.stringify({ token }),
    })
  } catch {
    throw new Error('連不到付款服務，請確認已部署 ecpay Edge Function')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    // 已經取得 ATM 帳號／超商代碼：回票券頁看繳費資訊
    if (data.pay_info) {
      location.hash = `#/r/${token}`
      location.reload()
      return
    }
    throw new Error(data.error ?? `付款服務錯誤（${res.status}），請確認已部署 ecpay Edge Function`)
  }
  const form = document.createElement('form')
  form.method = 'POST'
  form.action = data.action
  for (const [k, v] of Object.entries(data.fields as Record<string, string>)) {
    const input = document.createElement('input')
    input.type = 'hidden'
    input.name = k
    input.value = v
    form.appendChild(input)
  }
  document.body.appendChild(form)
  form.submit()
}

/** 管理員呼叫 ecpay Edge Function（刷退、補開／作廢／折讓發票），會帶上登入憑證 */
export async function ecpayAdmin<T = Record<string, unknown>>(
  action: string,
  body: Record<string, unknown>,
): Promise<T> {
  const { data: s } = await supabase.auth.getSession()
  let res: Response
  try {
    res = await fetch(`${supabaseUrl}/functions/v1/ecpay?action=${action}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${s.session?.access_token ?? ''}`,
      },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('連不到付款服務，請確認已部署最新版 ecpay Edge Function')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? `付款服務錯誤（${res.status}）`)
  return data as T
}

/** 發票類型 */
export const invoiceTypes: { value: InvoiceInfo['type']; label: string; hint: string }[] = [
  { value: 'member', label: '電子發票（寄到 Email）', hint: '存在綠界會員載具，中獎會通知你' },
  { value: 'mobile', label: '手機條碼載具', hint: '「/」開頭共 8 碼' },
  { value: 'cdc', label: '自然人憑證', hint: '2 個英文字母加 14 個數字' },
  { value: 'donate', label: '捐贈發票', hint: '填受贈單位的愛心碼' },
  { value: 'company', label: '公司報帳（統一編號）', hint: '會開立紙本證明聯寄送' },
]

export function invoiceLabel(i: InvoiceInfo | null | undefined) {
  if (!i || i.type === 'member') return '電子發票（Email）'
  if (i.type === 'mobile') return `手機條碼 ${i.carrier}`
  if (i.type === 'cdc') return `自然人憑證 ${i.carrier}`
  if (i.type === 'donate') return `捐贈（愛心碼 ${i.love_code}）`
  if (i.type === 'company') return `統編 ${i.tax_id}・${i.title}`
  return ''
}

/** 統一編號檢查（財政部新制：加權和可被 5 整除） */
export function validTaxId(v: string) {
  if (!/^\d{8}$/.test(v)) return false
  const w = [1, 2, 1, 2, 1, 2, 4, 1]
  let sum = 0
  for (let i = 0; i < 8; i++) {
    const x = Number(v[i]) * w[i]
    sum += Math.floor(x / 10) + (x % 10)
  }
  return sum % 5 === 0 || (v[6] === '7' && (sum + 1) % 5 === 0)
}

/** 前端先檢查發票資訊，回傳錯誤訊息或 null */
export function invoiceError(i: InvoiceInfo): string | null {
  if (i.type === 'mobile' && !/^\/[0-9A-Z.+-]{7}$/.test(i.carrier.trim().toUpperCase()))
    return '手機條碼格式是「/」加 7 碼英數字'
  if (i.type === 'cdc' && !/^[A-Z]{2}\d{14}$/.test(i.carrier.trim().toUpperCase()))
    return '自然人憑證條碼是 2 個英文字母加 14 個數字'
  if (i.type === 'donate' && !/^\d{3,7}$/.test(i.love_code.trim())) return '愛心碼是 3 到 7 位數字'
  if (i.type === 'company') {
    if (!validTaxId(i.tax_id.trim())) return '統一編號不正確'
    if (!i.title.trim()) return '請填寫公司抬頭'
    if (!i.address.trim()) return '請填寫發票寄送地址'
  }
  return null
}

/** ATM／超商繳費資訊的顯示文字 */
export function payInfoRows(p: PayInfo): [string, string][] {
  const rows: [string, string][] = []
  if (p.vAccount) {
    rows.push(['付款方式', 'ATM 轉帳'], ['銀行代碼', p.BankCode ?? ''], ['虛擬帳號', p.vAccount])
  } else if (p.PaymentNo) {
    rows.push(['付款方式', '超商代碼繳費'], ['繳費代碼', p.PaymentNo])
  }
  if (p.TradeAmt) rows.push(['金額', `NT$ ${Number(p.TradeAmt).toLocaleString()}`])
  if (p.ExpireDate) rows.push(['繳費期限', p.vAccount ? `${p.ExpireDate} 23:59` : p.ExpireDate])
  return rows
}

export const refundMethods = { card: '綠界刷退', transfer: '轉帳匯回', cash: '現金', other: '其他' } as const
