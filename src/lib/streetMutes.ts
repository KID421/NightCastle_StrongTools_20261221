import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'

/** 夜城街道被禁聲的人（0047）。名字與原因只有管理員和本人拿得到 */
export interface StreetMute {
  user_id: string
  name: string | null
  /** 空白＝直到管理員解除 */
  until: string | null
  left_ms: number | null
  reason: string | null
}

const POLL = 60_000

/** 禁聲名單：每分鐘更新，有人的禁聲到期時立刻更新 */
export function useStreetMutes() {
  const [mutes, setMutes] = useState<StreetMute[]>([])
  const [error, setError] = useState<string | null>(null)
  /** 給 Realtime 事件用，不必重新連線就讀得到最新名單 */
  const muted = useRef(new Set<string>())
  const load = useRef<() => Promise<void>>(async () => {})

  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let latest = 0
    load.current = async () => {
      const turn = ++latest
      clearTimeout(timer)
      const { data, error } = await supabase.rpc('street_mute_list')
      if (!alive || turn !== latest) return
      let wait = POLL
      if (error) {
        // 還沒執行 0047 就不用一直問
        if (error.code === 'PGRST202') return setError('請先執行 0047 的 SQL')
        // 暫時連不上時沿用原本的名單
        setError(error.message)
      } else {
        const list = data as StreetMute[]
        muted.current = new Set(list.map((m) => m.user_id))
        setMutes(list)
        setError(null)
        wait = Math.min(POLL, ...list.map((m) => (m.left_ms ?? POLL) + 500))
      }
      timer = setTimeout(() => void load.current(), wait)
    }
    void load.current()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [])

  const reload = useCallback(() => load.current(), [])
  return { mutes, muted, error, reload }
}
