import { addDays, ymd } from '../../lib/date'
import { trafficPages } from '../../lib/traffic'

export interface Slot {
  visitors: number
  visits: number
  views: number
  clicks: number
  logins: number
  seconds: number
  staff: number
  guest: number
  visitor: number
  fresh: number
}
export type Totals = Pick<Slot, 'visitors' | 'visits' | 'views' | 'clicks' | 'logins' | 'seconds' | 'fresh'>
export interface PageRow {
  path: string
  views: number
  prev_views: number
  clicks: number
  seconds: number
  visitors: number
}
export interface PersonRow {
  user_id: string
  visits: number
  views: number
  clicks: number
  logins: number
  seconds: number
  last_at: string
}
/** traffic_report() 的回傳內容（0032） */
export interface Report {
  since: string | null
  bytes: number
  active_now: number
  hourly: boolean
  totals: Totals | null
  prev: Totals | null
  series: { at: string; future: boolean; cur: Slot | null; prev: Slot | null }[]
  heat: { dow: number; hour: number; visits: number; clicks: number }[]
  pages: PageRow[]
  devices: { name: string; visits: number }[]
  sources: { name: string | null; visits: number }[]
  audiences: { name: string; visitors: number; clicks: number; seconds: number }[]
  people: PersonRow[]
}

export type Audience = 'all' | 'staff' | 'guest' | 'visitor'
export const audienceLabel: Record<Audience, string> = {
  all: '所有人',
  staff: '夥伴與管理員',
  guest: '一般成員',
  visitor: '訪客（未登入）',
}
export const deviceLabel: Record<string, string> = { desktop: '電腦', mobile: '手機', tablet: '平板' }
export const pageLabel = (path: string) => trafficPages[path] ?? path

export type MetricKey = 'visitors' | 'visits' | 'views' | 'clicks' | 'logins' | 'stay'
export const num = (n: number) => Math.round(n).toLocaleString('zh-TW')

export function duration(sec: number) {
  const s = Math.round(sec)
  if (s < 60) return `${s} 秒`
  const m = Math.floor(s / 60)
  if (m < 60) return s % 60 ? `${m} 分 ${s % 60} 秒` : `${m} 分`
  const h = Math.floor(m / 60)
  return m % 60 ? `${num(h)} 小時 ${m % 60} 分` : `${num(h)} 小時`
}

type Counts = Pick<Slot, 'visitors' | 'visits' | 'views' | 'clicks' | 'logins' | 'seconds'>
export const metrics: Record<MetricKey, { label: string; hint: string; of: (t: Counts) => number; format: (n: number) => string }> = {
  visitors: { label: '訪客人數', hint: '不重複的人；沒登入的以瀏覽器計算', of: (t) => t.visitors, format: num },
  visits: { label: '造訪次數', hint: '閒置超過 30 分鐘再回來，算新的一次', of: (t) => t.visits, format: num },
  views: { label: '瀏覽次數', hint: '打開頁面的次數', of: (t) => t.views, format: num },
  clicks: { label: '點擊次數', hint: '點按鈕、連結、輸入欄位的次數', of: (t) => t.clicks, format: num },
  logins: { label: '登入次數', hint: '用 Discord 登入的次數；保持登入再回來不算', of: (t) => t.logins, format: num },
  stay: {
    label: '平均停留時間',
    hint: '每次造訪實際停留多久；切到別的分頁或閒置超過 5 分鐘不算',
    of: (t) => (t.visits ? t.seconds / t.visits : 0),
    format: duration,
  },
}
export const metricKeys = Object.keys(metrics) as MetricKey[]

export const weekdays = ['週一', '週二', '週三', '週四', '週五', '週六', '週日']

/** 橫軸與提示框的時間文字 */
export function slotLabel(at: string, hourly: boolean, long = false) {
  if (hourly) return at.slice(11, 16)
  const [y, m, d] = at.slice(0, 10).split('-').map(Number)
  const day = weekdays[(new Date(y, m - 1, d).getDay() + 6) % 7]
  return long ? `${m}/${d}（${day}）` : `${m}/${d}`
}

/** 台灣時間的今天 */
export function taipeiToday() {
  return new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)
}
export function shiftDay(day: string, n: number) {
  return ymd(addDays(new Date(`${day}T00:00:00`), n))
}
export const dayCount = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400_000) + 1

/** 下載 CSV（Excel 可直接開） */
export function downloadCsv(name: string, rows: (string | number)[][]) {
  // 開頭是 = + - @ 的文字（例如成員名字）會被 Excel 當成公式，前面加單引號
  const cell = (v: string | number) => `"${String(typeof v === 'string' && /^[=+\-@\t]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`
  const text = '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  a.download = `${name}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}
