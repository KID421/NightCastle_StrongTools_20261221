import { supabaseAnonKey, supabaseUrl, type RegStatus } from './supabase'

export const regStatuses: Record<RegStatus | 'expired', { label: string; tone: string }> = {
  pending: { label: '待付款', tone: 'warn' },
  paid: { label: '已付款', tone: 'pos' },
  free: { label: '已報名', tone: 'pos' },
  cancelled: { label: '已取消', tone: 'muted' },
  refunded: { label: '已退款', tone: 'muted' },
  waitlist: { label: '候補中', tone: 'info' },
  expired: { label: '付款逾時', tone: 'muted' },
}

/** 付款期限：一般報名 30 分鐘；從候補遞補的人看 hold_until */
export const payBefore = (r: { created_at: string; hold_until?: string | null }) =>
  r.hold_until ? new Date(r.hold_until).getTime() : new Date(r.created_at).getTime() + 30 * 60_000

/** 超過付款期限沒付款的報名視為逾時（名額會釋出） */
export const isExpired = (r: { status: string; created_at: string; hold_until?: string | null }) =>
  r.status === 'pending' && Date.now() > payBefore(r)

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
  if (!res.ok) throw new Error(data.error ?? `付款服務錯誤（${res.status}），請確認已部署 ecpay Edge Function`)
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
