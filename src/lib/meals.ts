import { supabase, type Registration } from './supabase'
import { twd } from './date'

/** 菜單的一個品項（0084）。同一道菜有不同份量就是兩筆，名稱相同 */
export interface MenuItem {
  id: string
  category: string
  name: string
  /** 份量或規格，例如 1 串、720ml */
  unit: string
  price: number
  note: string
  /** false＝停止點餐，已經點的保留 */
  available: boolean
  /** 算不算餐點：報名費能折抵、計入低消（0090）；暢飲方案是 false。還沒執行 SQL 時沒有這個欄位，視為可以 */
  offsettable?: boolean
}

/** 報名時選了這些選項的人，自動帶入一份（0086） */
export interface PlanLink {
  plan_question?: string | null
  plan_options?: string[]
}
/** 夥伴看到的菜單品項 */
export type StaffItem = MenuItem & PlanLink & { sort: number }

/** 報名者看到的菜單與自己的點餐 */
export interface MealMenu {
  open: boolean
  deadline: string | null
  note: string | null
  /** 已付的報名費可以折抵的金額 */
  credit: number
  /** 每人低消，暢飲方案不算（0090、0091） */
  minimum?: number | null
  items: MenuItem[]
  /** 品項 ID → 數量 */
  order: Record<string, number>
  /** 報名方案自動帶入的品項，已經算在 order 裡（0086） */
  plan?: string[]
  order_note: string
  updated_at: string | null
}

export interface MealOrderRow {
  registration_id: string
  note: string
  updated_at: string
  items: { item_id: string; qty: number }[]
}

export type MealReg = Pick<Registration, 'id' | 'name' | 'status' | 'amount' | 'ticket_token' | 'created_at' | 'answers'>

const fail = (error: { message: string; code?: string } | null) => {
  if (!error) return
  // 資料表或函式還不存在
  if (['42P01', 'PGRST205', 'PGRST202'].includes(error.code ?? '')) throw new Error('點餐功能還沒啟用，請管理員執行 0084 的 SQL')
  throw new Error(error.message)
}

export async function loadMealMenu(token: string) {
  const { data, error } = await supabase.rpc('meal_menu', { p_token: token })
  fail(error)
  return data as MealMenu | null
}

export async function placeMealOrder(token: string, order: Record<string, number>, plan: string[], note: string, total: number) {
  const { data, error } = await supabase.rpc('place_meal_order', {
    p_token: token,
    // 只由方案帶入的不用送，資料庫會自己加
    p_items: Object.entries(order).filter(([id, qty]) => qty > 1 || !plan.includes(id)).map(([id, qty]) => ({ id, qty })),
    p_note: note,
    p_total: total,
  })
  fail(error)
  return data as MealMenu | null
}

export async function loadMeals(projectId: string) {
  const [items, orders, regs] = await Promise.all([
    supabase.from('menu_items').select('*').eq('project_id', projectId).order('sort').order('created_at'),
    supabase.from('meal_orders').select('registration_id, note, updated_at, items:meal_order_items(item_id, qty)').eq('project_id', projectId),
    supabase
      .from('registrations')
      .select('id, name, status, amount, ticket_token, created_at, answers')
      .eq('project_id', projectId)
      .in('status', ['paid', 'free'])
      .order('created_at'),
  ])
  fail(items.error)
  fail(orders.error)
  fail(regs.error)
  return {
    items: items.data as StaffItem[],
    orders: orders.data as MealOrderRow[],
    regs: regs.data as MealReg[],
  }
}

export type MenuDraft = Omit<MenuItem, 'id'> & PlanLink

export async function addMenuItem(projectId: string, draft: MenuDraft, sort: number) {
  fail((await supabase.from('menu_items').insert({ ...draft, project_id: projectId, sort })).error)
}
export async function saveMenuItem(id: string, patch: Partial<MenuDraft>) {
  fail((await supabase.from('menu_items').update(patch).eq('id', id)).error)
}
/** 整個分類一起改能不能用報名費折抵 */
export async function setOffsettable(ids: string[], offsettable: boolean) {
  fail((await supabase.from('menu_items').update({ offsettable }).in('id', ids)).error)
}
export async function deleteMenuItem(id: string) {
  fail((await supabase.from('menu_items').delete().eq('id', id)).error)
}

const groupBy = <T>(list: T[], key: (x: T) => string) => {
  const m = new Map<string, T[]>()
  for (const x of list) m.set(key(x), [...(m.get(key(x)) ?? []), x])
  return [...m]
}

/** 分類 → 菜名 → 各種份量，順序照菜單 */
export const menuSections = <T extends MenuItem>(items: T[]) =>
  groupBy(items, (i) => i.category).map(([category, list]) => ({
    category: category || '其他',
    dishes: groupBy(list, (i) => i.name).map(([name, options]) => ({ name, options })),
  }))

export const orderTotal = (items: MenuItem[], order: Record<string, number>) =>
  items.reduce((s, i) => s + i.price * (order[i.id] ?? 0), 0)

/** 報名費折抵：只抵可折抵的餐點，暢飲方案全額付 */
export function mealBill(lines: { item: MenuItem; qty: number }[], credit: number, minimum?: number | null) {
  const sum = (list: typeof lines) => list.reduce((s, l) => s + l.item.price * l.qty, 0)
  const total = sum(lines)
  /** 不能折抵的金額 */
  const full = sum(lines.filter((l) => l.item.offsettable === false))
  const used = Math.min(credit, total - full)
  /** 餐點離低消還差多少 */
  const short = Math.max(0, (minimum ?? 0) - (total - full))
  return { total, full, used, due: total - used, short }
}

/** 「份」是最一般的單位，不用特別寫出來 */
export const itemLabel = (i: MenuItem) => (i.unit && i.unit !== '份' ? `${i.name}（${i.unit}）` : i.name)

export interface MealPerson {
  reg: MealReg
  /** plan＝報名方案自動帶入 */
  lines: { item: MenuItem; qty: number; plan: boolean }[]
  /** 自己點過餐，不只是方案帶入的 */
  ordered: boolean
  note: string
  total: number
  credit: number
  /** 實際折抵多少 */
  used: number
  /** 暢飲方案等不能折抵的金額 */
  full: number
  /** 餐點離低消還差多少 */
  short: number
  /** 折抵後還要付的錢；報名費比較多時不退 */
  due: number
}

export const inPlan = (i: PlanLink, answers?: Record<string, string>) =>
  Boolean(i.plan_question && i.plan_options?.includes(answers?.[i.plan_question] ?? ''))

/** 每個人和每個品項的統計，含報名方案帶入的品項。取消或退款的人不算 */
export function mealStats(items: StaffItem[], orders: MealOrderRow[], regs: MealReg[], offset: boolean, minimum?: number | null) {
  const byReg = new Map(orders.map((o) => [o.registration_id, o]))
  const people: MealPerson[] = regs.map((reg) => {
    const o = byReg.get(reg.id)
    const qty = new Map(o?.items.map((i) => [i.item_id, i.qty]))
    const lines = items.flatMap((item) => {
      const plan = inPlan(item, reg.answers)
      const n = Math.max(qty.get(item.id) ?? 0, plan ? 1 : 0)
      return n ? [{ item, qty: n, plan }] : []
    })
    const credit = offset && reg.status === 'paid' ? reg.amount : 0
    return { reg, lines, ordered: qty.size > 0, note: o?.note ?? '', credit, ...mealBill(lines, credit, minimum) }
  })
  const counts = new Map<string, number>()
  for (const p of people) for (const l of p.lines) counts.set(l.item.id, (counts.get(l.item.id) ?? 0) + l.qty)
  return {
    ordered: people.filter((p) => p.ordered),
    missing: people.filter((p) => !p.ordered),
    /** 有餐費的人，包含只有報名方案的 */
    billed: people.filter((p) => p.lines.length),
    counts,
    total: people.reduce((s, p) => s + p.total, 0),
    due: people.reduce((s, p) => s + p.due, 0),
  }
}

/** 給餐廳的點餐單 */
export function kitchenText(title: string, items: MenuItem[], stats: ReturnType<typeof mealStats>) {
  const rows = menuSections(items.filter((i) => stats.counts.has(i.id))).flatMap((s) => [
    '',
    `【${s.category}】`,
    ...s.dishes.flatMap((d) => d.options.map((i) => `${itemLabel(i)} × ${stats.counts.get(i.id)}`)),
  ])
  const notes = [...stats.ordered, ...stats.missing].filter((p) => p.note).map((p) => `${p.reg.name}：${p.note}`)
  return [`${title} 點餐單（${stats.billed.length} 位）`, ...rows, ...(notes.length ? ['', '【備註】', ...notes] : []), '', `合計 ${twd(stats.total)}`].join('\n')
}

/** 每個人點了什麼、要付多少 */
export const peopleText = (title: string, stats: ReturnType<typeof mealStats>) =>
  [
    `${title} 每人餐費`,
    ...stats.billed.flatMap((p) => [
      '',
      `${p.reg.name}：${p.credit ? `原價 ${twd(p.total)}，報名費折抵 ${twd(p.used)}${p.full ? `（暢飲方案 ${twd(p.full)} 不折抵）` : ''}，` : ''}實際要付 ${twd(p.due)}${p.short ? `，低消還差 ${twd(p.short)}` : ''}`,
      ...p.lines.map((l) => `・${itemLabel(l.item)} × ${l.qty}${l.plan ? '（報名方案）' : ''}`),
    ]),
    '',
    `合計：原價 ${twd(stats.total)}，實際要收 ${twd(stats.due)}`,
  ].join('\n')
