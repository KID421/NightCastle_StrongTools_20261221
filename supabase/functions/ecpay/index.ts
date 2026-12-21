// 夜城工具人：綠界（ECPay）全方位金流
//
// 一個函式處理三件事，用網址上的 ?action= 區分：
//   checkout  報名頁呼叫，回傳要送到綠界付款頁的表單欄位（含檢查碼）
//   notify    綠界伺服器通知付款結果（ReturnURL），驗證後標記已付款並自動記帳
//   result    付款完成後綠界把瀏覽器帶回來（OrderResultURL），轉回網站的票券頁
//
// 部署：Supabase Dashboard → Edge Functions → Deploy a new function → Via Editor，
//       名稱填 ecpay，貼上這個檔案，並關閉「Verify JWT」（綠界的通知不會帶登入憑證）。
// 設定：Edge Function Secrets 可設定 ECPAY_MERCHANT_ID、ECPAY_HASH_KEY、ECPAY_HASH_IV、
//       ECPAY_STAGE（1＝測試環境，0＝正式）、SITE_URL。沒設定時使用綠界公開的測試商店。

// deno-lint-ignore no-explicit-any
const g = globalThis as any
const env = (k: string): string | undefined => (g.Deno ? g.Deno.env.get(k) : g.process?.env?.[k]) ?? undefined

// 綠界公開的測試商店資料（只能在測試環境使用）
const STAGE_MERCHANT = { id: '3002607', key: 'pwFHCqoQZGmho4w6', iv: 'EkRm7iFT261dpevs' }

export function config() {
  const stage = (env('ECPAY_STAGE') ?? '1') !== '0'
  return {
    stage,
    merchantId: env('ECPAY_MERCHANT_ID') ?? STAGE_MERCHANT.id,
    hashKey: env('ECPAY_HASH_KEY') ?? STAGE_MERCHANT.key,
    hashIV: env('ECPAY_HASH_IV') ?? STAGE_MERCHANT.iv,
    endpoint: stage
      ? 'https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5'
      : 'https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5',
    siteUrl: (env('SITE_URL') ?? 'https://kid421.github.io/NightCastle_StrongTools_20261221/').replace(/\/?$/, '/'),
    supabaseUrl: env('SUPABASE_URL') ?? '',
    serviceKey: env('SUPABASE_SERVICE_ROLE_KEY') ?? JSON.parse(env('SUPABASE_SECRET_KEYS') ?? '{}').default ?? '',
  }
}

/** 綠界檢查碼：參數依名稱排序 → 前後加 HashKey/HashIV → .NET 風格 URL encode → 小寫 → SHA256 → 大寫 */
export async function checkMacValue(params: Record<string, string>, hashKey: string, hashIV: string) {
  const keys = Object.keys(params)
    .filter((k) => k !== 'CheckMacValue')
    .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
  const raw = `HashKey=${hashKey}&${keys.map((k) => `${k}=${params[k]}`).join('&')}&HashIV=${hashIV}`
  const encoded = encodeURIComponent(raw).replace(/%20/g, '+').replace(/'/g, '%27').replace(/~/g, '%7e').toLowerCase()
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(encoded))
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
}

/** 台灣時間 yyyy/MM/dd HH:mm:ss */
export function taipeiTime(d = new Date()) {
  const t = new Date(d.getTime() + 8 * 3600_000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${t.getUTCFullYear()}/${p(t.getUTCMonth() + 1)}/${p(t.getUTCDate())} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}:${p(t.getUTCSeconds())}`
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
  })

async function db(path: string, init: RequestInit = {}) {
  const c = config()
  const headers: Record<string, string> = { apikey: c.serviceKey, 'Content-Type': 'application/json' }
  if (c.serviceKey.startsWith('eyJ')) headers.Authorization = `Bearer ${c.serviceKey}`
  const res = await fetch(`${c.supabaseUrl}/rest/v1/${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers ?? {}) },
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`資料庫錯誤 ${res.status}: ${text}`)
  return text ? JSON.parse(text) : null
}

const clean = (s: string, max: number) => s.replace(/[#&=<>'"\\]/g, ' ').slice(0, max)

/** 報名頁 → 產生綠界付款表單 */
async function checkout(req: Request) {
  const { token } = await req.json().catch(() => ({}))
  if (!/^[0-9a-f-]{36}$/i.test(token ?? '')) return json({ error: '缺少報名資料' }, 400)
  const rows = await db(
    `registrations?ticket_token=eq.${token}&select=id,status,amount,ticket_name,created_at,hold_until,projects(name,reg_slug)`,
  )
  const r = rows?.[0]
  if (!r) return json({ error: '找不到這筆報名' }, 404)
  if (r.status === 'paid') return json({ error: '這筆報名已經付款完成', paid: true }, 409)
  if (r.status !== 'pending') return json({ error: '這筆報名無法付款' }, 409)
  // 一般報名保留 30 分鐘；從候補遞補的人看 hold_until（0017）
  const payBefore = r.hold_until ? new Date(r.hold_until).getTime() : new Date(r.created_at).getTime() + 30 * 60_000
  if (Date.now() > payBefore) {
    return json(
      { error: r.hold_until ? '遞補的付款期限已過，請聯絡主辦單位' : '保留名額已超過 30 分鐘，請重新報名' },
      410,
    )
  }

  // 每次前往付款都換新的訂單編號（綠界不接受重複編號）
  const tradeNo = `NC${taipeiTime().replace(/\D/g, '').slice(2)}${crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()}`
  await db(`registrations?id=eq.${r.id}&status=eq.pending`, {
    method: 'PATCH',
    body: JSON.stringify({ trade_no: tradeNo }),
  })

  const c = config()
  const fn = `${c.supabaseUrl}/functions/v1/ecpay`
  const fields: Record<string, string> = {
    MerchantID: c.merchantId,
    MerchantTradeNo: tradeNo,
    MerchantTradeDate: taipeiTime(),
    PaymentType: 'aio',
    TotalAmount: String(r.amount),
    TradeDesc: clean('夜城活動報名', 200),
    ItemName: clean(`${r.projects?.name ?? '夜城活動'} ${r.ticket_name}`, 200),
    ReturnURL: `${fn}?action=notify`,
    OrderResultURL: `${fn}?action=result`,
    ClientBackURL: `${c.siteUrl}#/e/${r.projects?.reg_slug ?? ''}`,
    ChoosePayment: 'ALL',
    // 隱藏需要事後繳費的方式（ATM 轉帳、超商代碼、條碼），避免超過 30 分鐘保留時間
    IgnorePayment: 'ATM#CVS#BARCODE',
    EncryptType: '1',
    CustomField1: token,
    NeedExtraPaidInfo: 'N',
  }
  fields.CheckMacValue = await checkMacValue(fields, c.hashKey, c.hashIV)
  return json({ action: c.endpoint, fields, stage: c.stage })
}

async function readForm(req: Request) {
  const params: Record<string, string> = {}
  new URLSearchParams(await req.text()).forEach((v, k) => (params[k] = v))
  return params
}

async function verified(params: Record<string, string>) {
  const c = config()
  return (
    params.MerchantID === c.merchantId &&
    !!params.CheckMacValue &&
    (await checkMacValue(params, c.hashKey, c.hashIV)) === params.CheckMacValue.toUpperCase()
  )
}

/** 綠界伺服器 → 付款結果通知，必須回 1|OK */
async function notify(req: Request) {
  const params = await readForm(req)
  if (!(await verified(params))) return new Response('0|CheckMacValue Error', { status: 400 })
  const c = config()
  // 正式環境不接受綠界後台的「模擬付款」
  const simulated = params.SimulatePaid === '1'
  if (params.RtnCode === '1' && (!simulated || c.stage)) {
    await db('rpc/mark_registration_paid', {
      method: 'POST',
      body: JSON.stringify({
        p_trade_no: params.MerchantTradeNo,
        p_amount: Number(params.TradeAmt),
        p_payment: params,
      }),
    })
  }
  return new Response('1|OK', { headers: { 'Content-Type': 'text/plain' } })
}

/** 付款後瀏覽器回到網站的票券頁 */
async function result(req: Request) {
  const params = await readForm(req)
  const c = config()
  const ok = await verified(params)
  const token = /^[0-9a-f-]{36}$/i.test(params.CustomField1 ?? '') ? params.CustomField1 : ''
  // 綠界的伺服器通知有時比瀏覽器晚到；信用卡成功時這裡也補記一次（重複呼叫不會重複記帳）
  if (ok && params.RtnCode === '1' && (params.SimulatePaid !== '1' || c.stage)) {
    await db('rpc/mark_registration_paid', {
      method: 'POST',
      body: JSON.stringify({
        p_trade_no: params.MerchantTradeNo,
        p_amount: Number(params.TradeAmt),
        p_payment: params,
      }),
    }).catch(() => {})
  }
  const target = token ? `${c.siteUrl}#/r/${token}` : c.siteUrl
  return new Response(null, { status: 303, headers: { Location: target } })
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const action = new URL(req.url).searchParams.get('action')
  try {
    if (action === 'checkout') return await checkout(req)
    if (action === 'notify') return await notify(req)
    if (action === 'result') return await result(req)
    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    console.error(e)
    if (action === 'notify') return new Response('0|Error', { status: 500 })
    return json({ error: (e as Error).message }, 500)
  }
}

if (g.Deno?.serve) g.Deno.serve(handler)
