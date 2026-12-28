import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'

/** 街道鬼抓人（0068）。誰是鬼、誰被抓都由資料庫決定，再從聊天頻道通知大家 */
export interface TagPlayer {
  id: string
  name: string
  oni: boolean
  /** 一開始就是鬼 */
  first: boolean
}
export interface TagGame {
  id: string
  minutes: number
  /** lobby：等人加入；hide：躲藏，鬼不能動；run：開始抓；over：結束 */
  phase: 'lobby' | 'hide' | 'run' | 'over'
  result: 'oni' | 'human' | 'stopped' | null
  players: TagPlayer[]
  /** 躲藏結束、整局結束的時間（performance.now() 的時間軸，不受電腦時鐘不準影響） */
  hideAt: number
  endAt: number
}

type Raw = Omit<TagGame, 'hideAt' | 'endAt'> & { hide_ms: number | null; left_ms: number | null }

const BEAT = 15_000 // 參加時多久回報一次還在；資料庫 50 秒沒收到就當作離開
const RESULT_MS = 20_000

const parse = (raw: unknown): TagGame | null => {
  const r = raw as Raw | null
  if (!r || typeof r.id !== 'string' || !Array.isArray(r.players)) return null
  const now = performance.now()
  const { hide_ms, left_ms, ...rest } = r
  return { ...rest, hideAt: now + (hide_ms ?? 0), endAt: now + (left_ms ?? 0) }
}

export const isPlaying = (g: TagGame | null) => g?.phase === 'hide' || g?.phase === 'run'

export function useStreetTag(me: string) {
  const [game, setGame] = useState<TagGame | null>(null)
  const [missing, setMissing] = useState(false) // 還沒執行 0068
  const mine = !!game && game.phase !== 'over' && game.players.some((p) => p.id === me)

  const take = useCallback((raw: unknown) => {
    const g = parse(raw)
    // 等人加入時取消的，直接收起來
    setGame((old) => (g?.phase === 'over' && g.result === 'stopped' && old?.phase === 'lobby' ? null : g))
  }, [])

  const sync = useCallback(async () => {
    const { data, error } = await supabase.rpc('street_tag_sync')
    if (!error) take(data)
    else if (error.code === 'PGRST202') setMissing(true)
  }, [take])

  const call = useCallback(
    async (fn: 'open' | 'join' | 'start' | 'catch' | 'stop', args: object = {}) => {
      const { data, error } = await supabase.rpc(`street_tag_${fn}`, args)
      if (error) throw new Error(error.code === 'PGRST202' ? '請先執行 0068 的 SQL' : error.message)
      take(data)
    },
    [take],
  )

  useEffect(() => void Promise.resolve().then(sync), [sync])
  useEffect(() => {
    if (!mine) return
    const timer = setInterval(() => void sync(), BEAT)
    return () => clearInterval(timer)
  }, [mine, sync])

  // 躲藏結束時自己換階段；時間到時問資料庫誰贏了；結果看一會兒就收起來
  useEffect(() => {
    if (!game) return
    const { phase, hideAt, endAt } = game
    if (phase === 'lobby') return
    const wait = phase === 'over' ? RESULT_MS : (phase === 'hide' ? hideAt : endAt + 300) - performance.now()
    const timer = setTimeout(
      () => {
        if (phase === 'hide') setGame((g) => (g === game ? { ...g, phase: 'run' } : g))
        else if (phase === 'over') setGame((g) => (g === game ? null : g))
        else void sync()
      },
      Math.max(phase === 'run' ? 500 : 0, wait),
    )
    return () => clearTimeout(timer)
  }, [game, sync])

  // 離開街道就退出，不會讓大家找一個不在的人
  const leaving = useRef(false)
  useEffect(() => {
    leaving.current = mine
  }, [mine])
  useEffect(
    () => () => {
      if (leaving.current) void supabase.rpc('street_tag_join', { p_join: false }).then(() => {})
    },
    [],
  )

  return { game, missing, take, call, close: useCallback(() => setGame(null), []) }
}
