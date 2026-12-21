// 夜城工具人：綠界（ECPay）全方位金流＋電子發票
//
// 一個函式處理所有事，用網址上的 ?action= 區分：
//   checkout        報名頁呼叫，回傳要送到綠界付款頁的表單欄位（含檢查碼）
//   notify          綠界伺服器通知付款結果（ReturnURL），驗證後標記已付款、自動記帳、開立電子發票
//   info            綠界伺服器通知 ATM 虛擬帳號／超商代碼（PaymentInfoURL），名額保留到繳費期限
//   result          付款完成或取號後綠界把瀏覽器帶回來，轉回網站的票券頁
//   refund          管理員：信用卡刷退（綠界 DoAction），並處理發票
//   invoice_issue   管理員：補開電子發票
//   invoice_refund  管理員：人工退費後作廢或折讓發票
//
// 部署：Supabase Dashboard → Edge Functions → ecpay → Code，貼上這個檔案 → Deploy，
//       並保持「Verify JWT」關閉（綠界的通知不會帶登入憑證；管理員動作由函式自己檢查身分）。
// 設定（Edge Function Secrets，沒設定時使用綠界公開的測試帳號）：
//   金流：ECPAY_MERCHANT_ID、ECPAY_HASH_KEY、ECPAY_HASH_IV、ECPAY_STAGE（1＝測試，0＝正式）
//   發票：ECPAY_INVOICE_MERCHANT_ID、ECPAY_INVOICE_HASH_KEY、ECPAY_INVOICE_HASH_IV、ECPAY_INVOICE_STAGE
//   其他：SITE_URL

// deno-lint-ignore no-explicit-any
const g = globalThis as any
const env = (k: string): string | undefined => (g.Deno ? g.Deno.env.get(k) : g.process?.env?.[k]) ?? undefined

// 綠界公開的測試帳號（只能在測試環境使用）
const STAGE_MERCHANT = { id: '3002607', key: 'pwFHCqoQZGmho4w6', iv: 'EkRm7iFT261dpevs' }
const STAGE_INVOICE = { id: '2000132', key: 'ejCk326UnaZWKisg', iv: 'q9jcZX8Ib9LM8wYk' }

export function config() {
  const stage = (env('ECPAY_STAGE') ?? '1') !== '0'
  const invStage = (env('ECPAY_INVOICE_STAGE') ?? env('ECPAY_STAGE') ?? '1') !== '0'
  return {
    stage,
    merchantId: env('ECPAY_MERCHANT_ID') ?? STAGE_MERCHANT.id,
    hashKey: env('ECPAY_HASH_KEY') ?? STAGE_MERCHANT.key,
    hashIV: env('ECPAY_HASH_IV') ?? STAGE_MERCHANT.iv,
    endpoint: stage
      ? 'https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5'
      : 'https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5',
    doAction: stage
      ? 'https://payment-stage.ecpay.com.tw/CreditDetail/DoAction'
      : 'https://payment.ecpay.com.tw/CreditDetail/DoAction',
    invoice: {
      stage: invStage,
      merchantId: env('ECPAY_INVOICE_MERCHANT_ID') ?? (invStage ? STAGE_INVOICE.id : ''),
      hashKey: env('ECPAY_INVOICE_HASH_KEY') ?? (invStage ? STAGE_INVOICE.key : ''),
      hashIV: env('ECPAY_INVOICE_HASH_IV') ?? (invStage ? STAGE_INVOICE.iv : ''),
      endpoint: invStage
        ? 'https://einvoice-stage.ecpay.com.tw/B2CInvoice/'
        : 'https://einvoice.ecpay.com.tw/B2CInvoice/',
    },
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

/** PHP urlencode（綠界 AES 加密前使用） */
const phpUrlEncode = (s: string) =>
  encodeURIComponent(s)
    .replace(/[!'()*~]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
    .replace(/%20/g, '+')

async function aesKey(hashKey: string, hashIV: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(hashKey), { name: 'AES-CBC' }, false, [
    'encrypt',
    'decrypt',
  ])
  return { key, iv: new TextEncoder().encode(hashIV) }
}

/** 綠界 AES：JSON → urlencode → AES-128-CBC（PKCS7）→ Base64 */
export async function aesEncrypt(data: unknown, hashKey: string, hashIV: string) {
  const { key, iv } = await aesKey(hashKey, hashIV)
  const plain = new TextEncoder().encode(phpUrlEncode(typeof data === 'string' ? data : JSON.stringify(data)))
  const buf = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, key, plain))
  let bin = ''
  buf.forEach((b) => (bin += String.fromCharCode(b)))
  return btoa(bin)
}

export async function aesDecrypt(b64: string, hashKey: string, hashIV: string) {
  const { key, iv } = await aesKey(hashKey, hashIV)
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
  const text = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, key, bytes))
  return decodeURIComponent(text.replace(/\+/g, ' '))
}

/** 台灣時間 yyyy/MM/dd HH:mm:ss */
export function taipeiTime(d = new Date()) {
  const t = new Date(d.getTime() + 8 * 3600_000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${t.getUTCFullYear()}/${p(t.getUTCMonth() + 1)}/${p(t.getUTCDate())} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}:${p(t.getUTCSeconds())}`
}

/** 綠界的台灣時間字串（yyyy/MM/dd 或 yyyy/MM/dd HH:mm:ss）→ Date；只有日期時算到當天 23:59:59 */
export function parseTaipei(s: string) {
  const m = s.trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/)
  if (!m) return null
  const [, y, mo, d, h, mi, se] = m
  const hasTime = h !== undefined
  return new Date(
    Date.UTC(+y, +mo - 1, +d, hasTime ? +h : 23, hasTime ? +mi : 59, hasTime ? +(se ?? 0) : 59) - 8 * 3600_000,
  )
}

/** 發票作廢期限：發票所屬雙月期的次月 13 日（台灣時間）之前，之後只能折讓 */
export function canVoid(invoiceDate: string | Date, now = new Date()) {
  const t = new Date(new Date(invoiceDate).getTime() + 8 * 3600_000)
  const endMonth = t.getUTCMonth() + (t.getUTCMonth() % 2 === 0 ? 1 : 0) // 0 起算：1–2 月 → 2 月（index 1）
  const deadline = Date.UTC(t.getUTCFullYear(), endMonth + 1, 13, 23, 59, 59) - 8 * 3600_000
  return now.getTime() <= deadline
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

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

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

const rpc = (fn: string, args: Record<string, unknown>) =>
  db(`rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) })

const clean = (s: string, max: number) => s.replace(/[#&=<>'"\\]/g, ' ').slice(0, max)

const UUID = /^[0-9a-f-]{36}$/i

/** 報名頁 → 產生綠界付款表單 */
async function checkout(req: Request) {
  const { token } = await req.json().catch(() => ({}))
  if (!UUID.test(token ?? '')) return json({ error: '缺少報名資料' }, 400)
  const rows = await db(
    `registrations?ticket_token=eq.${token}&select=id,status,amount,ticket_name,created_at,hold_until,pay_info,projects(name,reg_slug,reg_offline_pay,reg_offline_days)`,
  )
  const r = rows?.[0]
  if (!r) return json({ error: '找不到這筆報名' }, 404)
  if (r.status === 'paid') return json({ error: '這筆報名已經付款完成', paid: true }, 409)
  if (r.status !== 'pending') return json({ error: '這筆報名無法付款' }, 409)
  // 一般報名保留 30 分鐘；從候補遞補、或已取得 ATM／超商繳費資訊的人看 hold_until
  const payBefore = r.hold_until ? new Date(r.hold_until).getTime() : new Date(r.created_at).getTime() + 30 * 60_000
  if (Date.now() > payBefore) {
    return json(
      { error: r.hold_until ? '付款期限已過，請聯絡主辦單位或重新報名' : '保留名額已超過 30 分鐘，請重新報名' },
      410,
    )
  }
  // 已經拿到 ATM 帳號／超商代碼：不能再開新訂單，否則舊的帳號繳費會對不上
  if (r.pay_info) return json({ error: '已取得繳費帳號／代碼，請依票券頁的資訊繳費', pay_info: true }, 409)

  // 每次前往付款都換新的訂單編號（綠界不接受重複編號）
  const tradeNo = `NC${taipeiTime().replace(/\D/g, '').slice(2)}${crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()}`
  await db(`registrations?id=eq.${r.id}&status=eq.pending`, {
    method: 'PATCH',
    body: JSON.stringify({ trade_no: tradeNo }),
  })

  const c = config()
  const fn = `${c.supabaseUrl}/functions/v1/ecpay`
  const offline = !!r.projects?.reg_offline_pay
  const days = Math.min(7, Math.max(1, Number(r.projects?.reg_offline_days ?? 2)))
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
    // 沒開放 ATM／超商的活動，隱藏需要事後繳費的方式，避免超過 30 分鐘保留時間
    IgnorePayment: offline ? 'BARCODE' : 'ATM#CVS#BARCODE',
    EncryptType: '1',
    CustomField1: token,
    NeedExtraPaidInfo: 'Y',
  }
  if (offline) {
    fields.ExpireDate = String(days) // ATM 繳費期限（天）
    fields.StoreExpireDate = String(days * 1440) // 超商代碼繳費期限（分鐘）
    fields.PaymentInfoURL = `${fn}?action=info`
    fields.ClientRedirectURL = `${fn}?action=result`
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

/** 付款成功：標記已付款（重複呼叫不會重複記帳），再開立電子發票 */
async function paid(params: Record<string, string>) {
  const res = await rpc('mark_registration_paid', {
    p_trade_no: params.MerchantTradeNo,
    p_amount: Number(params.TradeAmt),
    p_payment: params,
  })
  try {
    await issueInvoice({ tradeNo: params.MerchantTradeNo })
  } catch (e) {
    console.error('開立發票失敗', e)
  }
  return res
}

const isPaidOk = (params: Record<string, string>) =>
  params.RtnCode === '1' && (params.SimulatePaid !== '1' || config().stage)

/** ATM／超商取號成功：記下繳費資訊，名額保留到繳費期限 */
const INFO_OK = ['2', '10100073']
async function recordInfo(params: Record<string, string>) {
  const expire = parseTaipei(params.ExpireDate ?? '')
  if (!expire) return
  const info: Record<string, string> = {}
  for (const k of [
    'PaymentType',
    'TradeAmt',
    'BankCode',
    'vAccount',
    'PaymentNo',
    'ExpireDate',
    'Barcode1',
    'Barcode2',
    'Barcode3',
  ]) {
    if (params[k]) info[k] = params[k]
  }
  await rpc('record_pay_info', { p_trade_no: params.MerchantTradeNo, p_info: info, p_expire: expire.toISOString() })
}

/** 綠界伺服器 → 付款結果通知，必須回 1|OK */
async function notify(req: Request) {
  const params = await readForm(req)
  if (!(await verified(params))) return new Response('0|CheckMacValue Error', { status: 400 })
  // 正式環境不接受綠界後台的「模擬付款」
  if (isPaidOk(params)) await paid(params)
  return new Response('1|OK', { headers: { 'Content-Type': 'text/plain' } })
}

/** 綠界伺服器 → ATM／超商取號結果，必須回 1|OK */
async function info(req: Request) {
  const params = await readForm(req)
  if (!(await verified(params))) return new Response('0|CheckMacValue Error', { status: 400 })
  if (INFO_OK.includes(params.RtnCode)) await recordInfo(params)
  return new Response('1|OK', { headers: { 'Content-Type': 'text/plain' } })
}

/** 付款或取號後瀏覽器回到網站的票券頁 */
async function result(req: Request) {
  const params = await readForm(req)
  const c = config()
  const ok = await verified(params)
  const token = UUID.test(params.CustomField1 ?? '') ? params.CustomField1 : ''
  // 綠界的伺服器通知有時比瀏覽器晚到；這裡也補記一次
  if (ok && isPaidOk(params)) await paid(params).catch(() => {})
  if (ok && INFO_OK.includes(params.RtnCode)) await recordInfo(params).catch(() => {})
  const target = token ? `${c.siteUrl}#/r/${token}` : c.siteUrl
  return new Response(null, { status: 303, headers: { Location: target } })
}

// ===================== 電子發票 =====================

type Reg = {
  id: string
  project_id: string
  name: string
  email: string
  phone: string | null
  amount: number
  status: string
  ticket_name: string
  trade_no: string | null
  payment: Record<string, string> | null
  invoice: Record<string, string> | null
  projects: { name: string } | null
}
type Invoice = {
  id: string
  relate_number: string
  amount: number
  status: string
  invoice_no: string | null
  invoice_date: string | null
  allowance_total: number
  allowances: unknown[]
  updated_at: string
}

const REG_FIELDS = 'id,project_id,name,email,phone,amount,status,ticket_name,trade_no,payment,invoice,projects(name)'

async function loadReg(by: { id?: string; tradeNo?: string }): Promise<Reg | null> {
  const filter = by.id ? `id=eq.${by.id}` : `trade_no=eq.${encodeURIComponent(by.tradeNo ?? '')}`
  const rows = await db(`registrations?${filter}&select=${REG_FIELDS}`)
  return rows?.[0] ?? null
}

/** 呼叫綠界電子發票 API（AES 加密的 JSON） */
async function invoiceApi(path: string, data: Record<string, unknown>) {
  const c = config().invoice
  const body = {
    MerchantID: c.merchantId,
    RqHeader: { Timestamp: Math.floor(Date.now() / 1000) },
    Data: await aesEncrypt({ MerchantID: c.merchantId, ...data }, c.hashKey, c.hashIV),
  }
  const res = await fetch(c.endpoint + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const out = await res.json().catch(() => null)
  if (!out) throw new Error(`綠界發票服務沒有回應（${res.status}）`)
  if (Number(out.TransCode) !== 1) throw new Error(`綠界發票：${out.TransMsg ?? '傳輸失敗'}`)
  const d = out.Data ? JSON.parse(await aesDecrypt(out.Data, c.hashKey, c.hashIV)) : {}
  if (Number(d.RtnCode) !== 1) throw new Error(`綠界發票：${d.RtnMsg ?? '失敗'}（${d.RtnCode}）`)
  return d
}

const nameOnly = (s: string, max: number) =>
  s
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .trim()
    .slice(0, max)

/** 依報名者選的發票類型組出開立參數 */
export function buyerFields(r: Pick<Reg, 'name' | 'email' | 'phone' | 'invoice'>, stage: boolean) {
  const inv = r.invoice ?? { type: 'member' }
  const f: Record<string, string> = {
    CustomerID: '',
    CustomerIdentifier: '',
    CustomerName: nameOnly(r.name, 60),
    CustomerAddr: '',
    CustomerPhone: '',
    // 測試環境不要寄到真實信箱
    CustomerEmail: stage ? 'test@example.com' : r.email,
    ClearanceMark: '',
    Print: '0',
    Donation: '0',
    LoveCode: '',
    CarrierType: '',
    CarrierNum: '',
  }
  if (inv.type === 'company') {
    f.CustomerIdentifier = inv.tax_id
    f.CustomerName = nameOnly(inv.title ?? r.name, 60)
    f.CustomerAddr = (inv.address ?? '').slice(0, 100)
    f.Print = '1'
  } else if (inv.type === 'donate') {
    f.Donation = '1'
    f.LoveCode = inv.love_code
  } else if (inv.type === 'mobile') {
    f.CarrierType = '3'
    f.CarrierNum = inv.carrier
  } else if (inv.type === 'cdc') {
    f.CarrierType = '2'
    f.CarrierNum = inv.carrier
  } else {
    f.CarrierType = '1' // 綠界會員載具，發票寄到 Email
  }
  return f
}

/** 付款成功後開立電子發票（已開過就不重開） */
async function issueInvoice(by: { id?: string; tradeNo?: string }, force = false) {
  const settings = (await db('app_settings?select=invoice_enabled'))?.[0]
  if (settings && settings.invoice_enabled === false && !force) return { skipped: '未啟用電子發票' }
  const r = await loadReg(by)
  if (!r || r.status !== 'paid' || r.amount <= 0 || !r.trade_no) return { skipped: '這筆不需要開發票' }
  const existing: Invoice[] = await db(`invoices?registration_id=eq.${r.id}&status=in.(issued,pending)&select=*`)
  const done = existing.find((i) => i.status === 'issued')
  if (done) return { invoice: done, already: true }
  // 綠界的伺服器通知和瀏覽器導回常常同時到：另一邊 1 分鐘內才開始開立的就不重複送
  const busy = existing.find((i) => i.status === 'pending' && Date.now() - new Date(i.updated_at).getTime() < 60_000)
  if (busy && !force) return { skipped: '發票開立中' }

  const c = config().invoice
  const buyer = r.invoice ?? { type: 'member' }
  const [row]: Invoice[] = await db('invoices?on_conflict=relate_number', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({
      registration_id: r.id,
      project_id: r.project_id,
      relate_number: r.trade_no,
      amount: r.amount,
      buyer,
      status: 'pending',
      error: null,
      stage: c.stage,
      updated_at: new Date().toISOString(),
    }),
  })
  if (!c.merchantId || !c.hashKey || !c.hashIV) {
    await db(`invoices?id=eq.${row.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'failed', error: '尚未設定正式的電子發票金鑰（ECPAY_INVOICE_*）' }),
    })
    return { error: '尚未設定正式的電子發票金鑰' }
  }
  const itemName = `${r.projects?.name ?? '夜城活動'} ${r.ticket_name}`.slice(0, 100)
  try {
    const d = await invoiceApi('Issue', {
      RelateNumber: r.trade_no,
      ...buyerFields(r, c.stage),
      TaxType: '1',
      SalesAmount: r.amount,
      InvoiceRemark: '夜城活動報名',
      InvType: '07',
      vat: '1',
      Items: [
        {
          ItemSeq: 1,
          ItemName: itemName,
          ItemCount: 1,
          ItemWord: '張',
          ItemPrice: r.amount,
          ItemTaxType: '1',
          ItemAmount: r.amount,
        },
      ],
    })
    const [saved] = await db(`invoices?id=eq.${row.id}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        status: 'issued',
        invoice_no: d.InvoiceNo,
        invoice_date: d.InvoiceDate ? parseTaipei(d.InvoiceDate)?.toISOString() : new Date().toISOString(),
        random_number: d.RandomNumber ?? null,
        error: null,
        updated_at: new Date().toISOString(),
      }),
    })
    return { invoice: saved }
  } catch (e) {
    await db(`invoices?id=eq.${row.id}&status=eq.pending`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'failed', error: (e as Error).message, updated_at: new Date().toISOString() }),
    })
    return { error: (e as Error).message }
  }
}

type InvoiceMode = 'auto' | 'void' | 'allowance' | 'none'

/** 退費後處理發票：全額且還在當期 → 作廢；否則 → 折讓 */
async function refundInvoice(r: Reg, amount: number, mode: InvoiceMode) {
  if (mode === 'none' || amount <= 0) return { skipped: '不處理發票' }
  const inv: Invoice | undefined = (
    await db(`invoices?registration_id=eq.${r.id}&status=eq.issued&order=created_at.desc&limit=1&select=*`)
  )?.[0]
  if (!inv || !inv.invoice_no || !inv.invoice_date) return { skipped: '這筆沒有已開立的發票' }
  const remain = inv.amount - inv.allowance_total
  if (amount > remain) throw new HttpError(400, `發票剩餘可折讓金額只有 NT$ ${remain}`)
  const full = amount >= remain && inv.allowance_total === 0
  let doVoid = mode === 'void' || (mode === 'auto' && full && canVoid(inv.invoice_date))
  if (mode === 'void' && !full) throw new HttpError(400, '部分退費只能折讓，不能作廢')
  if (mode === 'void' && !canVoid(inv.invoice_date)) doVoid = false
  const c = config().invoice
  const invoiceDay = taipeiTime(new Date(inv.invoice_date)).slice(0, 10).replace(/\//g, '-')

  if (doVoid) {
    await invoiceApi('Invalid', { InvoiceNo: inv.invoice_no, InvoiceDate: invoiceDay, Reason: '活動退費' })
    await db(`invoices?id=eq.${inv.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: 'void',
        void_reason: '活動退費',
        voided_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
    })
    return { voided: inv.invoice_no }
  }

  const d = await invoiceApi('Allowance', {
    InvoiceNo: inv.invoice_no,
    InvoiceDate: invoiceDay,
    AllowanceNotify: c.stage ? 'N' : 'E',
    CustomerName: nameOnly(r.name, 60),
    NotifyMail: c.stage ? '' : r.email,
    NotifyPhone: '',
    AllowanceAmount: amount,
    Items: [
      {
        ItemSeq: 1,
        ItemName: `退費 ${r.ticket_name}`.slice(0, 100),
        ItemCount: 1,
        ItemWord: '式',
        ItemPrice: amount,
        ItemTaxType: '1',
        ItemAmount: amount,
      },
    ],
  })
  const entry = {
    no: d.IA_Allow_No ?? null,
    amount,
    date: new Date().toISOString(),
    remain: d.IA_Remain_Allowance_Amt ?? remain - amount,
  }
  await db(`invoices?id=eq.${inv.id}`, {
    method: 'PATCH',
    body: JSON.stringify({
      allowance_total: inv.allowance_total + amount,
      allowances: [...(inv.allowances ?? []), entry],
      updated_at: new Date().toISOString(),
    }),
  })
  return { allowance: entry }
}

// ===================== 管理員動作 =====================

/** 確認呼叫的人是管理員（用網站登入的憑證） */
async function requireAdmin(req: Request) {
  const c = config()
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) throw new HttpError(401, '請先登入')
  const res = await fetch(`${c.supabaseUrl}/auth/v1/user`, {
    headers: { apikey: c.serviceKey, Authorization: `Bearer ${token}` },
  })
  const user = res.ok ? await res.json() : null
  if (!user?.id) throw new HttpError(401, '登入已過期，請重新登入')
  const rows = await db(`profiles?id=eq.${user.id}&select=role`)
  if (rows?.[0]?.role !== 'admin') throw new HttpError(403, '只有管理員可以操作')
  return user.id as string
}

/** 綠界信用卡請退款（DoAction） */
async function doAction(r: Reg, action: 'R' | 'N' | 'E', amount: number) {
  const c = config()
  const params: Record<string, string> = {
    MerchantID: c.merchantId,
    MerchantTradeNo: r.payment?.MerchantTradeNo ?? r.trade_no ?? '',
    TradeNo: r.payment?.TradeNo ?? '',
    Action: action,
    TotalAmount: String(amount),
  }
  params.CheckMacValue = await checkMacValue(params, c.hashKey, c.hashIV)
  const res = await fetch(c.doAction, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
  })
  const out = Object.fromEntries(new URLSearchParams(await res.text()))
  return { ok: out.RtnCode === '1', msg: out.RtnMsg ?? `HTTP ${res.status}` }
}

/** 刷退：先試退刷（已關帳），全額時再試放棄授權（未關帳），最後試取消關帳＋放棄 */
async function cardRefund(r: Reg, amount: number) {
  const plans: ('R' | 'N' | 'E')[][] = amount === r.amount ? [['R'], ['N'], ['E', 'N']] : [['R']]
  const log: string[] = []
  for (const plan of plans) {
    let ok = true
    for (const a of plan) {
      const res = await doAction(r, a, amount)
      log.push(`${a}：${res.ok ? '成功' : res.msg}`)
      if (!res.ok) {
        ok = false
        break
      }
    }
    if (ok) return log
  }
  throw new HttpError(502, `綠界刷退失敗（${log.join('；')}）。可以到綠界廠商後台手動刷退，再用「手動退費」記錄。`)
}

async function adminAction(req: Request, action: string) {
  const uid = await requireAdmin(req)
  const body = await req.json().catch(() => ({}))
  if (!UUID.test(body.id ?? '')) throw new HttpError(400, '缺少報名資料')
  const r = await loadReg({ id: body.id })
  if (!r) throw new HttpError(404, '找不到這筆報名')
  const mode: InvoiceMode = ['auto', 'void', 'allowance', 'none'].includes(body.invoice) ? body.invoice : 'auto'

  if (action === 'invoice_issue') return json(await issueInvoice({ id: r.id }, true))

  if (action === 'invoice_refund') {
    const amount = Number(body.amount ?? r.amount)
    return json({ invoice: await refundInvoice(r, amount, mode) })
  }

  // refund：信用卡刷退
  const amount = Number(body.amount)
  if (!Number.isInteger(amount) || amount <= 0 || amount > r.amount) {
    throw new HttpError(400, `退費金額要在 1 到 ${r.amount} 之間`)
  }
  if (r.status !== 'paid') throw new HttpError(409, '只有已付款的報名可以退費')
  if (!String(r.payment?.PaymentType ?? '').startsWith('Credit')) {
    throw new HttpError(400, '這筆不是信用卡付款，請用「手動退費」並自行匯回')
  }
  const log = await cardRefund(r, amount)
  await rpc('apply_refund', {
    p_id: r.id,
    p_amount: amount,
    p_note: body.note ?? null,
    p_account: body.account ?? null,
    p_method: 'card',
    p_done: true,
    p_by: uid,
  })
  let invoice: unknown = null
  try {
    invoice = await refundInvoice(r, amount, mode)
  } catch (e) {
    invoice = { error: (e as Error).message }
  }
  return json({ ok: true, log, invoice })
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const action = new URL(req.url).searchParams.get('action') ?? ''
  try {
    if (action === 'checkout') return await checkout(req)
    if (action === 'notify') return await notify(req)
    if (action === 'info') return await info(req)
    if (action === 'result') return await result(req)
    if (['refund', 'invoice_issue', 'invoice_refund'].includes(action)) return await adminAction(req, action)
    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    console.error(e)
    if (action === 'notify' || action === 'info') return new Response('0|Error', { status: 500 })
    if (e instanceof HttpError) return json({ error: e.message }, e.status)
    return json({ error: (e as Error).message }, 500)
  }
}

if (g.Deno?.serve) g.Deno.serve(handler)
