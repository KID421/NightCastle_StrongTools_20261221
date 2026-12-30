import { useCallback, useEffect, useState } from 'react'
import { supabase, type Registration, type TicketType } from './supabase'
import { useRealtime } from './realtime'
import { isExpired } from './registration'

type CountTicket = Pick<TicketType, 'id' | 'capacity' | 'active'>
type CountReg = Pick<
  Registration,
  'ticket_type_id' | 'status' | 'created_at' | 'hold_until' | 'transfer_reported_at'
>

/** 一場活動的報名人數與名額 */
export interface RegCount {
  /** 已付款與免費報名 */
  joined: number
  /** 還沒完成付款或等夥伴確認匯款，名額先保留 */
  pending: number
  waitlist: number
  /** 名額；有票種不限名額時是 null */
  capacity: number | null
  /** 報名頁還能報的名額，算法和資料庫的 ticket_taken 一樣 */
  left: number | null
}

export function countRegs(tickets: CountTicket[], regs: CountReg[]): RegCount {
  const joined = regs.filter((r) => r.status === 'paid' || r.status === 'free')
  const pending = regs.filter((r) => r.status === 'pending' && !isExpired(r))
  const taken = [...joined, ...pending]
  // 停售的票種不再放出名額，只計入已經報名的人
  const active = tickets.filter((t) => t.active)
  const open = active.length ? active : tickets
  let capacity: number | null = null
  let left: number | null = null
  if (open.length && open.every((t) => t.capacity)) {
    const ids = new Set(open.map((t) => t.id))
    capacity =
      open.reduce((s, t) => s + (t.capacity ?? 0), 0) +
      taken.filter((r) => !r.ticket_type_id || !ids.has(r.ticket_type_id)).length
    left = open.reduce(
      (s, t) => s + Math.max(0, (t.capacity ?? 0) - taken.filter((r) => r.ticket_type_id === t.id).length),
      0,
    )
  }
  return {
    joined: joined.length,
    pending: pending.length,
    waitlist: regs.filter((r) => r.status === 'waitlist').length,
    capacity,
    left,
  }
}

const PAGE = 1000

/** 各活動的報名人數；沒有票種也沒有報名的活動不會出現在結果裡。給 projectId 時只讀那一場 */
export function useRegCounts(projectId?: string) {
  const [counts, setCounts] = useState<Map<string, RegCount>>(new Map())
  const load = useCallback(async () => {
    let tq = supabase.from('ticket_types').select('id, project_id, capacity, active')
    if (projectId) tq = tq.eq('project_id', projectId)
    const t = await tq
    if (t.error) return
    const regs: (CountReg & { project_id: string })[] = []
    // Supabase 一次最多回傳 1000 筆，分批讀完才不會少算
    for (let from = 0; ; from += PAGE) {
      let rq = supabase
        .from('registrations')
        .select('project_id, ticket_type_id, status, created_at, hold_until, transfer_reported_at')
        .in('status', ['paid', 'free', 'pending', 'waitlist'])
      if (projectId) rq = rq.eq('project_id', projectId)
      const r = await rq.order('id').range(from, from + PAGE - 1)
      if (r.error) return
      regs.push(...(r.data as typeof regs))
      if (r.data.length < PAGE) break
    }
    const tickets = t.data as (CountTicket & { project_id: string })[]
    const ids = new Set([...tickets, ...regs].map((x) => x.project_id))
    setCounts(
      new Map(
        [...ids].map((id) => [
          id,
          countRegs(
            tickets.filter((x) => x.project_id === id),
            regs.filter((x) => x.project_id === id),
          ),
        ]),
      ),
    )
  }, [projectId])
  useEffect(() => {
    void load()
  }, [load])
  useRealtime('registrations', load)
  useRealtime('ticket_types', load)
  return counts
}

/** 名額旁的補充：剩 5 位・2 位待確認 */
export const regCountNote = (c: RegCount) =>
  [
    c.left === null ? '不限名額' : c.left ? `剩 ${c.left} 位` : '已額滿',
    c.pending && `${c.pending} 位待付款確認`,
    c.waitlist && `${c.waitlist} 位候補`,
  ]
    .filter(Boolean)
    .join('・')
