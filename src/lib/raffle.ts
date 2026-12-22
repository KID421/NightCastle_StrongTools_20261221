import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { useRealtime } from './realtime'
import { PHOTO_BUCKET } from './receipts'

/** 抽獎（0037） */
export interface RafflePrize {
  id: string
  project_id: string
  name: string
  sponsor: string | null
  quantity: number
  photo: string | null
  allow_repeat: boolean
  sort: number
}

export type NameStyle = 'discord' | 'masked' | 'full'

export interface RaffleSettings {
  ticket_ids: string[]
  name_style: NameStyle
  current_prize: string | null
}

export interface RaffleWinner {
  id: string
  project_id: string
  prize_id: string
  batch: string
  registration_id: string | null
  guest_id: string | null
  name: string
  discord: string | null
  status: 'won' | 'forfeited'
  claimed_at: string | null
  drawn_at: string
}

/** 可以抽的人 */
export interface Entrant {
  id: string
  kind: 'reg' | 'guest'
  name: string
  discord: string | null
}

export const nameStyles: { value: NameStyle; label: string }[] = [
  { value: 'discord', label: 'Discord 名稱' },
  { value: 'masked', label: '姓名隱藏中間字' },
  { value: 'full', label: '完整姓名' },
]

export const MAX_DRAW = 50

/** 林書瑜 → 林〇瑜；Kevin Chen → Kevin C. */
export function maskName(name: string) {
  const n = name.trim()
  const words = n.split(/\s+/)
  if (words.length > 1 && /^[\x20-\x7e\u00c0-\u024f]+$/.test(n)) return `${words[0]} ${words[words.length - 1][0]}.`
  const c = [...n]
  if (c.length <= 1) return n
  if (c.length === 2) return `${c[0]}〇`
  return `${c[0]}${'〇'.repeat(Math.min(c.length - 2, 3))}${c[c.length - 1]}`
}

/** 大螢幕上的名字；sub 是第二行，讓同名的人分得出來 */
export function screenName(
  p: { name: string; discord: string | null; kind?: Entrant['kind']; registration_id?: string | null },
  style: NameStyle,
): { main: string; sub: string | null } {
  // 手動加入的名字是夥伴自己打的，照原樣顯示
  const guest = p.kind ? p.kind === 'guest' : !p.registration_id
  const discord = p.discord?.trim()
  if (style === 'full' || guest) return { main: p.name, sub: null }
  if (style === 'masked' || !discord) return { main: maskName(p.name), sub: null }
  return { main: discord, sub: maskName(p.name) }
}

export const wonCount = (winners: RaffleWinner[], prizeId: string) =>
  winners.filter((w) => w.prize_id === prizeId && w.status === 'won').length

const defaults: RaffleSettings = { ticket_ids: [], name_style: 'discord', current_prize: null }

interface RaffleData {
  prizes: RafflePrize[]
  settings: RaffleSettings
  winners: RaffleWinner[]
  /** 目前獎項可以抽的人 */
  pool: Entrant[]
}

/** 目前獎項：選過的那個；沒選過就是第一個還沒抽完的 */
export function currentPrize({ prizes, settings, winners }: Omit<RaffleData, 'pool'>) {
  return (
    prizes.find((p) => p.id === settings.current_prize) ??
    prizes.find((p) => wonCount(winners, p.id) < p.quantity) ??
    prizes[0] ??
    null
  )
}

/** 讀取獎項、中獎紀錄與名單。pollMs：即時同步斷線時的備援 */
export function useRaffle(projectId: string, pollMs = 0) {
  const [data, setData] = useState<RaffleData | null>(null)
  const [error, setError] = useState<string | null>(null)
  // 只採用最後一次讀取的結果，避免慢的回應蓋掉剛切換的獎項
  const seq = useRef(0)

  const load = useCallback(async () => {
    const mine = ++seq.current
    const [p, s, w] = await Promise.all([
      supabase.from('raffle_prizes').select('*').eq('project_id', projectId).order('sort').order('created_at'),
      supabase.from('raffle_settings').select('*').eq('project_id', projectId).maybeSingle(),
      supabase.from('raffle_winners').select('*').eq('project_id', projectId).order('drawn_at').order('name'),
    ])
    const failed = p.error ?? s.error ?? w.error
    if (mine !== seq.current) return
    if (failed) return setError(failed.message)
    const base = {
      prizes: p.data as RafflePrize[],
      settings: (s.data as RaffleSettings | null) ?? defaults,
      winners: w.data as RaffleWinner[],
    }
    const pool = await supabase.rpc('raffle_pool', { p_project: projectId, p_prize: currentPrize(base)?.id ?? null })
    if (mine !== seq.current) return
    if (pool.error) return setError(pool.error.message)
    setError(null)
    setData({ ...base, pool: (pool.data as Entrant[]).sort((a, b) => (a.id < b.id ? -1 : 1)) })
  }, [projectId])

  useEffect(() => {
    void load()
  }, [load])
  useEffect(() => {
    if (!pollMs) return
    const t = setInterval(() => void load(), pollMs)
    return () => clearInterval(t)
  }, [load, pollMs])
  useRealtime('raffle_prizes', load)
  useRealtime('raffle_settings', load)
  useRealtime('raffle_winners', load)
  useRealtime('raffle_guests', load)
  useRealtime('raffle_exclusions', load)
  useRealtime('registrations', load)

  const saveSettings = useCallback(
    async (patch: Partial<RaffleSettings>) => {
      seq.current++ // 作廢進行中的讀取
      setData((d) => d && { ...d, settings: { ...d.settings, ...patch } })
      const { error } = await supabase
        .from('raffle_settings')
        .upsert({ project_id: projectId, ...patch }, { onConflict: 'project_id' })
      void load()
      return error?.message ?? null
    },
    [projectId, load],
  )

  return { data, error, reload: load, saveSettings }
}

// 沒收到回應的那一次抽獎：重按時用同一個代碼，資料庫會回傳同一批結果，不會多抽
let unanswered: { prizeId: string; batch: string } | null = null

export async function drawRaffle(prizeId: string, count: number) {
  const batch = unanswered?.prizeId === prizeId ? unanswered.batch : crypto.randomUUID()
  unanswered = { prizeId, batch }
  const { data, error } = await supabase
    .rpc('raffle_draw', { p_prize: prizeId, p_count: count, p_batch: batch })
    .abortSignal(AbortSignal.timeout(12_000))
  if (error) {
    if (!error.code || !/^[0-9A-Z]{5}$/.test(error.code))
      throw new Error('網路不穩，沒有收到結果。再按一次會接續同一次抽獎，不會多抽。')
    unanswered = null
    throw new Error(error.message)
  }
  unanswered = null
  return data as RaffleWinner[]
}

/** 大螢幕已經從同步收到這一批了，不用再重送 */
export function answered(batch: string) {
  if (unanswered?.batch === batch) unanswered = null
}

const photoCache = new Map<string, string>()

/** 獎品照片先整張下載：大螢幕會開整晚，簽名網址一小時就過期 */
export function usePrizePhotos(prizes: RafflePrize[]) {
  const [, setLoaded] = useState(0)
  const key = prizes.map((p) => p.photo ?? '').join('|')
  useEffect(() => {
    let alive = true
    for (const path of key.split('|')) {
      if (!path || photoCache.has(path)) continue
      void supabase.storage
        .from(PHOTO_BUCKET)
        .download(path)
        .then(({ data }) => {
          if (!data) return
          photoCache.set(path, URL.createObjectURL(data))
          if (alive) setLoaded((n) => n + 1)
        })
    }
    return () => {
      alive = false
    }
  }, [key])
  return (path: string | null) => (path ? (photoCache.get(path) ?? null) : null)
}
