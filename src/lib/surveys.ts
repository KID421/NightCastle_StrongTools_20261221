/** 問卷：型別、題型設定與統計工具 */
import { plainText } from './mentions'

export type QuestionType =
  | 'short'
  | 'long'
  | 'single'
  | 'multiple'
  | 'dropdown'
  | 'scale'
  | 'rating'
  | 'nps'
  | 'number'
  | 'date'
  | 'email'
  | 'section'

export interface Question {
  id: string
  type: QuestionType
  /** 題目與補充說明可以有 @標記 與 #標籤，純文字場合用 questionTitle() */
  title: string
  description?: string
  /** 圖片（project-photos 的路徑，0026） */
  image?: string
  required?: boolean
  options?: string[]
  allow_other?: boolean
  min?: number
  max?: number
  min_label?: string
  max_label?: string
}

export type SurveyStatus = 'draft' | 'open' | 'closed'
export type Audience = 'public' | 'community' | 'staff'

export interface Survey {
  id: string
  title: string
  description: string | null
  /** 封面與標籤（0026） */
  cover?: string | null
  tags?: string[]
  mentions?: string[]
  /** 公開到官網（0030） */
  is_public?: boolean
  questions: Question[]
  status: SurveyStatus
  audience: Audience
  anonymous: boolean
  one_response: boolean
  closes_at: string | null
  thank_you: string | null
  project_id: string | null
  created_by: string | null
  opened_at: string | null
  created_at: string
  updated_at: string
}

export type Answer = string | number | string[]

export interface SurveyResponse {
  id: string
  survey_id: string
  respondent_id: string | null
  answers: Record<string, Answer>
  duration_sec: number | null
  created_at: string
}

export const questionTypes: { type: QuestionType; label: string; group: string }[] = [
  { type: 'single', label: '單選', group: '選擇' },
  { type: 'multiple', label: '複選', group: '選擇' },
  { type: 'dropdown', label: '下拉選單', group: '選擇' },
  { type: 'scale', label: '線性刻度', group: '評分' },
  { type: 'rating', label: '星等評分', group: '評分' },
  { type: 'nps', label: '推薦分數（NPS 0–10）', group: '評分' },
  { type: 'short', label: '簡答', group: '文字' },
  { type: 'long', label: '詳答', group: '文字' },
  { type: 'number', label: '數字', group: '其他' },
  { type: 'date', label: '日期', group: '其他' },
  { type: 'email', label: 'Email', group: '其他' },
  { type: 'section', label: '段落說明（不用回答）', group: '其他' },
]
export const typeLabel = (t: QuestionType) => questionTypes.find((x) => x.type === t)?.label ?? t

export const isChoice = (t: QuestionType) => t === 'single' || t === 'multiple' || t === 'dropdown'
export const isNumeric = (t: QuestionType) => t === 'scale' || t === 'rating' || t === 'nps' || t === 'number'
/** 可以拿來交叉分析、篩選的題目（有限的類別） */
export const isCategorical = (q: Question) =>
  isChoice(q.type) || q.type === 'scale' || q.type === 'rating' || q.type === 'nps'

export const statusLabel: Record<SurveyStatus, { label: string; tone: string }> = {
  draft: { label: '草稿', tone: 'muted' },
  open: { label: '開放填寫', tone: 'pos' },
  closed: { label: '已結束', tone: 'info' },
}
export const audienceLabel: Record<Audience, string> = {
  public: '任何人（不用登入）',
  community: '登入的成員',
  staff: '只有夥伴',
}

export const newId = () => Math.random().toString(36).slice(2, 9)

export function blankQuestion(type: QuestionType = 'single'): Question {
  const q: Question = { id: newId(), type, title: '', required: false }
  if (isChoice(type)) q.options = ['選項 1', '選項 2']
  if (type === 'scale') Object.assign(q, { min: 1, max: 5, min_label: '非常不同意', max_label: '非常同意' })
  if (type === 'rating') q.max = 5
  return q
}

/** 題型切換時保留能保留的設定 */
export function changeType(q: Question, type: QuestionType): Question {
  const base = blankQuestion(type)
  return {
    ...base,
    id: q.id,
    title: q.title,
    description: q.description,
    image: q.image,
    required: type === 'section' ? false : q.required,
    options: isChoice(type) ? (q.options?.length ? q.options : base.options) : undefined,
    allow_other: isChoice(type) && type !== 'dropdown' ? q.allow_other : undefined,
  }
}

/** 刻度題的所有可能值 */
export function scaleValues(q: Question): number[] {
  if (q.type === 'nps') return Array.from({ length: 11 }, (_, i) => i)
  if (q.type === 'rating') return Array.from({ length: q.max ?? 5 }, (_, i) => i + 1)
  if (q.type === 'scale') {
    const min = q.min ?? 1
    const max = q.max ?? 5
    return Array.from({ length: max - min + 1 }, (_, i) => min + i)
  }
  return []
}

/** 一題的回答轉成類別陣列（複選會有多個；「其他：xxx」歸成「其他」） */
export function categoriesOf(_q: Question, a: Answer | undefined): string[] {
  if (a === undefined || a === null || a === '') return []
  const list = Array.isArray(a) ? a : [String(a)]
  return list.map((x) => (String(x).startsWith('其他：') ? '其他' : String(x)))
}

/** 類別題的所有類別（依題目設定的順序） */
export function categoryLevels(q: Question): string[] {
  if (isChoice(q.type)) return [...(q.options ?? []), ...(q.allow_other ? ['其他'] : [])]
  return scaleValues(q).map(String)
}

export interface NumStats {
  n: number
  mean: number
  median: number
  sd: number
  min: number
  max: number
  q1: number
  q3: number
}

const quantile = (sorted: number[], p: number) => {
  if (!sorted.length) return NaN
  const i = (sorted.length - 1) * p
  const lo = Math.floor(i)
  const hi = Math.ceil(i)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo)
}

export function numStats(values: number[]): NumStats | null {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
  if (!v.length) return null
  const mean = v.reduce((s, x) => s + x, 0) / v.length
  const sd = v.length > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / (v.length - 1)) : 0
  return {
    n: v.length,
    mean,
    median: quantile(v, 0.5),
    sd,
    min: v[0],
    max: v[v.length - 1],
    q1: quantile(v, 0.25),
    q3: quantile(v, 0.75),
  }
}

/** NPS：推薦者（9–10）比例 − 批評者（0–6）比例 */
export function nps(values: number[]) {
  const n = values.length
  if (!n) return null
  const promoters = values.filter((x) => x >= 9).length
  const passives = values.filter((x) => x >= 7 && x <= 8).length
  const detractors = values.filter((x) => x <= 6).length
  return {
    score: Math.round(((promoters - detractors) / n) * 100),
    promoters,
    passives,
    detractors,
    n,
  }
}

/** 卡方獨立性檢定：回傳卡方值、自由度、p 值、Cramér's V */
export function chiSquare(table: number[][]) {
  const rows = table.filter((r) => r.some((x) => x > 0))
  const colTotals = rows[0] ? rows[0].map((_, j) => rows.reduce((s, r) => s + r[j], 0)) : []
  const keep = colTotals.map((t) => t > 0)
  const t = rows.map((r) => r.filter((_, j) => keep[j]))
  const R = t.length
  const C = t[0]?.length ?? 0
  if (R < 2 || C < 2) return null
  const rowSum = t.map((r) => r.reduce((s, x) => s + x, 0))
  const colSum = t[0].map((_, j) => t.reduce((s, r) => s + r[j], 0))
  const N = rowSum.reduce((s, x) => s + x, 0)
  let chi = 0
  let lowExpected = 0
  for (let i = 0; i < R; i++)
    for (let j = 0; j < C; j++) {
      const e = (rowSum[i] * colSum[j]) / N
      if (e < 5) lowExpected++
      chi += (t[i][j] - e) ** 2 / e
    }
  const df = (R - 1) * (C - 1)
  return {
    chi,
    df,
    p: 1 - chiSquareCdf(chi, df),
    v: Math.sqrt(chi / (N * Math.min(R - 1, C - 1))),
    n: N,
    unreliable: lowExpected / (R * C) > 0.2,
  }
}

// 卡方分布 CDF：正規化下不完全 Gamma 函數 P(df/2, x/2)
function chiSquareCdf(x: number, k: number) {
  if (x <= 0) return 0
  return gammaP(k / 2, x / 2)
}
function gammaP(a: number, x: number) {
  if (x < a + 1) {
    let sum = 1 / a
    let term = sum
    for (let n = 1; n < 500; n++) {
      term *= x / (a + n)
      sum += term
      if (Math.abs(term) < Math.abs(sum) * 1e-12) break
    }
    return sum * Math.exp(-x + a * Math.log(x) - logGamma(a))
  }
  // 連分數
  let b = x + 1 - a
  let c = 1 / 1e-300
  let d = 1 / b
  let h = d
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a)
    b += 2
    d = an * d + b
    if (Math.abs(d) < 1e-300) d = 1e-300
    c = b + an / c
    if (Math.abs(c) < 1e-300) c = 1e-300
    d = 1 / d
    const del = d * c
    h *= del
    if (Math.abs(del - 1) < 1e-12) break
  }
  return 1 - Math.exp(-x + a * Math.log(x) - logGamma(a)) * h
}
function logGamma(z: number): number {
  const g = 7
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ]
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z)
  z -= 1
  let x = c[0]
  for (let i = 1; i < g + 2; i++) x += c[i] / (z + i)
  const t = z + g + 0.5
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x)
}

/** 文字回答的常見詞：英文取單字，中文取連續 2 字詞（去掉常見虛詞） */
const STOP = new Set(
  '的了是在我有和就不也都很到說要去你會著沒看好自己這那就是一個我們你們他們可以覺得非常比較什麼因為所以但是如果還是而且還有一下'.split(
    '',
  ),
)
const STOP_WORDS = new Set([
  '我們',
  '你們',
  '他們',
  '可以',
  '覺得',
  '非常',
  '比較',
  '什麼',
  '因為',
  '所以',
  '但是',
  '如果',
  '還是',
  '而且',
  '還有',
  '一下',
  '這個',
  '那個',
  '有點',
  '希望',
  '然後',
  'the',
  'and',
  'for',
  'that',
  'this',
  'with',
  'was',
  'are',
  'you',
])
export function topTerms(texts: string[], limit = 20) {
  const freq = new Map<string, number>()
  for (const t of texts) {
    const seen = new Set<string>()
    for (const w of t.toLowerCase().match(/[a-z][a-z0-9'-]{2,}/g) ?? []) if (!STOP_WORDS.has(w)) seen.add(w)
    for (const run of t.match(/[\u4e00-\u9fff]+/g) ?? []) {
      for (let i = 0; i < run.length - 1; i++) {
        const w = run.slice(i, i + 2)
        if (STOP.has(w[0]) && STOP.has(w[1])) continue
        if (!STOP_WORDS.has(w)) seen.add(w)
      }
    }
    // 每份回答同一個詞只算一次
    for (const w of seen) freq.set(w, (freq.get(w) ?? 0) + 1)
  }
  return [...freq.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
}

/** 匯出 CSV（Excel 可直接開） */
export function responsesCsv(s: Survey, rows: SurveyResponse[], nameOf: (id: string | null) => string) {
  const qs = s.questions.filter((q) => q.type !== 'section')
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`
  const head = [
    '填答時間',
    ...(s.anonymous ? [] : ['填答者']),
    '花費秒數',
    ...qs.map(questionTitle),
  ]
  const lines = rows.map((r) =>
    [
      new Date(r.created_at).toLocaleString('zh-TW', { hour12: false }),
      ...(s.anonymous ? [] : [r.respondent_id ? nameOf(r.respondent_id) : '訪客']),
      r.duration_sec != null ? String(r.duration_sec) : '',
      ...qs.map((q) => {
        const a = r.answers[q.id]
        return a === undefined ? '' : Array.isArray(a) ? a.join('、') : String(a)
      }),
    ]
      .map(esc)
      .join(','),
  )
  return '\ufeff' + [head.map(esc).join(','), ...lines].join('\n')
}

export const surveyUrl = (id: string) => `${location.origin}${location.pathname}#/s/${id}`
/** 預覽：看得到填答頁，但不會真的送出 */
export const previewPath = (id: string) => `/s/${id}?preview=1`
export const previewUrl = (id: string) => `${surveyUrl(id)}?preview=1`
/** 題目的純文字（@ 標記換成名字） */
export const questionTitle = (q: Question) => plainText(q.title) || '（未命名題目）'
