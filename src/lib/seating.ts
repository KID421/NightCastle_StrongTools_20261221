import { supabase, type Registration } from './supabase'

/** 座位安排（0083）。tall＝直放的長桌；mark＝場地標示，沒有椅子 */
export type SeatShape = 'rect' | 'tall' | 'round' | 'mark'

export interface SeatTable {
  id: string
  project_id: string
  name: string
  shape: SeatShape
  seats: number
  /** 桌子中心在平面圖上的位置 */
  x: number
  y: number
  sort: number
}

export interface SeatRow {
  id: string
  registration_id: string | null
  name: string | null
  table_id: string | null
  seat_no: number | null
  is_leader: boolean
}

/** 可以排位的人：報名者或手動加入的名字 */
export interface SeatPerson {
  /** 報名 ID；手動加入的是 seat_people 的 ID */
  ref: string
  name: string
  guest: boolean
  /** 自動選桌長的優先順序：2 管理員、1 夥伴、0 其他人 */
  staff: number
  /** 還在等確認收款 */
  unpaid: boolean
  answers: Record<string, string>
  tableId: string | null
  seat: number | null
  leader: boolean
}

export interface SeatPlacement {
  ref: string
  table_id: string
  seat: number
  leader: boolean
}

/** 已報名、待確認收款的人，加上手動加入的名字；依報名先後排序 */
export function seatPeople(regs: Registration[], rows: SeatRow[], roles: Map<string, string>, expired: (r: Registration) => boolean): SeatPerson[] {
  const byReg = new Map(rows.filter((r) => r.registration_id).map((r) => [r.registration_id, r]))
  const at = (r?: SeatRow) => ({ tableId: r?.table_id ?? null, seat: r?.seat_no ?? null, leader: r?.is_leader ?? false })
  return [
    ...regs
      // 付款逾時但已經坐好的人仍要看得到，才不會有一張看起來空、卻坐不下去的椅子
      .filter((r) => r.status === 'paid' || r.status === 'free' || (r.status === 'pending' && (!expired(r) || byReg.get(r.id)?.table_id)))
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((r) => ({
        ref: r.id,
        name: r.name,
        guest: false,
        staff: { admin: 2, member: 1 }[roles.get(r.user_id ?? '') ?? ''] ?? 0,
        unpaid: r.status === 'pending',
        answers: r.answers ?? {},
        ...at(byReg.get(r.id)),
      })),
    ...rows
      .filter((r) => !r.registration_id)
      .map((r) => ({ ref: r.id, name: r.name ?? '', guest: true, staff: 0, unpaid: false, answers: {}, ...at(r) })),
  ]
}

export const realTables = (tables: SeatTable[]) => tables.filter((t) => t.shape !== 'mark')

function shuffle<T>(list: T[]) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** 每桌選一位桌長：已經有的不動，管理員優先，其次夥伴，再來是那桌最早報名的人 */
export function pickLeaders(tables: SeatTable[], people: SeatPerson[]): SeatPlacement[] {
  return realTables(tables).flatMap((t) => {
    const here = people.filter((p) => p.tableId === t.id)
    if (!here.length || here.some((p) => p.leader)) return []
    const p = here.find((x) => x.staff === 2) ?? here.find((x) => x.staff) ?? here.find((x) => !x.guest) ?? here[0]
    return [{ ref: p.ref, table_id: t.id, seat: p.seat!, leader: true }]
  })
}

export type SeatMode = 'mix' | 'order' | `q:${string}`

/**
 * 自動排位：把還沒有座位的人平均分到各桌，已經坐好的人不動。
 * mix 隨機打散，夥伴分散到不同桌；order 依報名先後；q:題目 同樣回答的坐在一起。
 */
export function autoSeat(tables: SeatTable[], people: SeatPerson[], mode: SeatMode): SeatPlacement[] {
  const open = realTables(tables).map((t) => {
    const here = people.filter((p) => p.tableId === t.id)
    const taken = new Set(here.map((p) => p.seat))
    return {
      t,
      free: Array.from({ length: t.seats }, (_, i) => i + 1).filter((s) => !taken.has(s)),
      seated: here.length,
      staff: here.filter((p) => p.staff).length,
      quota: 0,
    }
  })
  let waiting = people.filter((p) => !p.tableId)
  // 每桌要再坐幾位：一次一位給目前人最少的那桌，直到坐滿或排完
  for (let i = 0; i < waiting.length; i++) {
    const next = open
      .filter((o) => o.quota < o.free.length)
      .sort((a, b) => a.seated + a.quota - (b.seated + b.quota) || a.t.sort - b.t.sort)[0]
    if (!next) break
    next.quota++
  }

  const out: SeatPlacement[] = []
  const put = (o: (typeof open)[number], p: SeatPerson) => {
    out.push({ ref: p.ref, table_id: o.t.id, seat: o.free.shift()!, leader: false })
    o.quota--
    if (p.staff) o.staff++
  }
  if (mode === 'mix') {
    waiting = shuffle(waiting)
    for (const p of waiting.filter((x) => x.staff).sort((a, b) => b.staff - a.staff)) {
      const o = open.filter((x) => x.quota > 0).sort((a, b) => a.staff - b.staff)[0]
      if (o) put(o, p)
    }
    waiting = waiting.filter((x) => !x.staff)
  } else if (mode !== 'order') {
    const key = (p: SeatPerson) => p.answers[mode.slice(2)] ?? ''
    // 人多的回答先排；沒填的放最後
    const size = new Map<string, number>()
    for (const p of waiting) size.set(key(p), (size.get(key(p)) ?? 0) + 1)
    waiting = [...waiting].sort(
      (a, b) =>
        Number(!key(a)) - Number(!key(b)) || size.get(key(b))! - size.get(key(a))! || key(a).localeCompare(key(b)),
    )
  }
  for (const o of open) while (o.quota > 0 && waiting.length) put(o, waiting.shift()!)
  return out
}

/** 把排位結果套到名單上，用來接著選桌長 */
export function withPlacements(people: SeatPerson[], rows: SeatPlacement[]) {
  const m = new Map(rows.map((r) => [r.ref, r]))
  return people.map((p) => {
    const r = m.get(p.ref)
    return r ? { ...p, tableId: r.table_id, seat: r.seat, leader: r.leader } : p
  })
}

export const placementsOf = (people: SeatPerson[]): SeatPlacement[] =>
  people.filter((p) => p.tableId).map((p) => ({ ref: p.ref, table_id: p.tableId!, seat: p.seat!, leader: p.leader }))

// ===== 平面圖 =====
export const chair = { w: 62, h: 34 }

/** 桌面大小與每張椅子相對桌子中心的位置 */
export function tableShape(t: Pick<SeatTable, 'shape' | 'seats'>) {
  const n = t.seats
  const seats: { x: number; y: number }[] = []
  if (t.shape === 'mark') return { w: 110, h: 44, seats, outerW: 110, outerH: 44 }
  if (t.shape === 'round') {
    const r = Math.max(46, (n * 66) / (2 * Math.PI) - 26)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI - Math.PI / 2
      seats.push({ x: Math.cos(a) * (r + 36), y: Math.sin(a) * (r + 24) })
    }
    return { w: r * 2, h: r * 2, seats, outerW: r * 2 + 72 + chair.w, outerH: r * 2 + 48 + chair.h }
  }
  // 長桌坐兩側，單數時第一側多一位
  const first = Math.ceil(n / 2)
  const step = t.shape === 'rect' ? chair.w + 6 : chair.h + 6
  const long = Math.max(first * step, 96)
  const wide = t.shape === 'rect' ? 58 : 84
  for (let i = 0; i < n; i++) {
    const side = i < first ? -1 : 1
    const count = side < 0 ? first : n - first
    const along = ((i < first ? i : i - first) - (count - 1) / 2) * step
    const across = side * (wide / 2 + 5 + (t.shape === 'rect' ? chair.h : chair.w) / 2)
    seats.push(t.shape === 'rect' ? { x: along, y: across } : { x: across, y: along })
  }
  return t.shape === 'rect'
    ? { w: long, h: wide, seats, outerW: long, outerH: wide + 2 * (chair.h + 5) }
    : { w: wide, h: long, seats, outerW: wide + 2 * (chair.w + 5), outerH: long }
}

const GAP = 44
/** 一排放幾桌：讓平面圖接近橫的長方形 */
export function gridLayout(tables: Pick<SeatTable, 'shape' | 'seats'>[], top = 0) {
  const boxes = tables.map(tableShape)
  const w = Math.max(...boxes.map((b) => b.outerW)) + GAP
  const h = Math.max(...boxes.map((b) => b.outerH)) + GAP
  const cols = Math.max(1, Math.min(tables.length, Math.round(Math.sqrt((tables.length * 2.4 * h) / w))))
  return tables.map((_, i) => ({
    x: Math.round(GAP / 2 + (i % cols) * w + w / 2),
    y: Math.round(top + GAP / 2 + Math.floor(i / cols) * h + h / 2),
  }))
}

/** 目前平面圖最下緣，新的桌子放在下面 */
export const floorBottom = (tables: SeatTable[]) =>
  tables.reduce((m, t) => Math.max(m, t.y + tableShape(t).outerH / 2), 0)

/** 下一個沒用過的「第 N 桌」 */
export function nextNames(tables: SeatTable[], count: number) {
  const used = new Set(tables.map((t) => t.name))
  const out: string[] = []
  for (let i = 1; out.length < count; i++) if (!used.has(`第 ${i} 桌`)) out.push(`第 ${i} 桌`)
  return out
}

/** 貼到 Discord 用的座位表 */
export function seatingText(title: string, tables: SeatTable[], people: SeatPerson[]) {
  const blocks = realTables(tables).flatMap((t) => {
    const here = people.filter((p) => p.tableId === t.id).sort((a, b) => a.seat! - b.seat!)
    if (!here.length) return []
    const leader = here.find((p) => p.leader)
    return [`${t.name}（${here.length} 位）${leader ? `桌長：${leader.name}` : ''}\n${here.map((p) => p.name).join('、')}`]
  })
  return [`${title} 座位表`, ...blocks].join('\n\n')
}

const needSql = (e: { code?: string; message: string }) =>
  e.code === 'PGRST202' || e.code === 'PGRST205' || e.code === '42P01'
    ? '請先在 Supabase 執行 0083_seating 的 SQL。'
    : e.message

/** 執行並把錯誤換成看得懂的說明 */
async function run<T>(q: PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>) {
  const { data, error } = await q
  if (error) throw new Error(needSql(error))
  return data as T
}

export async function loadSeating(projectId: string) {
  const [tables, rows, regs] = await Promise.all([
    run<SeatTable[]>(supabase.from('seat_tables').select('*').eq('project_id', projectId).order('sort').order('created_at')),
    run<SeatRow[]>(supabase.from('seat_people').select('*').eq('project_id', projectId).order('created_at')),
    run<Registration[]>(supabase.from('registrations').select('*').eq('project_id', projectId)),
  ])
  return { tables, rows, regs }
}

export const moveSeat = (project: string, ref: string, table: string | null, seat: number | null) =>
  run<null>(supabase.rpc('seat_move', { p_project: project, p_ref: ref, p_table: table, p_seat: seat }))
export const setLeader = (project: string, ref: string, on: boolean) =>
  run<null>(supabase.rpc('seat_leader', { p_project: project, p_ref: ref, p_on: on }))
export const applySeats = (project: string, rows: SeatPlacement[], reset: boolean) =>
  run<number>(supabase.rpc('seat_apply', { p_project: project, p_rows: rows, p_reset: reset }))
export const saveTables = (rows: SeatTable[]) =>
  run<null>(supabase.from('seat_tables').upsert(rows.map(({ id, project_id, name, shape, seats, x, y, sort }) => ({ id, project_id, name, shape, seats, x, y, sort }))))
export const patchTable = (id: string, patch: Partial<SeatTable>) =>
  run<null>(supabase.from('seat_tables').update(patch).eq('id', id))
export const deleteTables = (ids: string[]) => run<null>(supabase.from('seat_tables').delete().in('id', ids))
export const addGuests = (project: string, names: string[]) =>
  run<null>(supabase.from('seat_people').insert(names.map((name) => ({ project_id: project, name: name.slice(0, 30) }))))
export const removeGuest = (id: string) => run<null>(supabase.from('seat_people').delete().eq('id', id))
