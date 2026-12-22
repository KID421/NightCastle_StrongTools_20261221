import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase, supabaseAnonKey, supabaseUrl } from './supabase'

/** 夜城街道的個人累計（0033）：停留時間與吃過的香腸 */
export interface StreetStats {
  seconds: number
  sausages: number
}

const TICK = 5_000
const FLUSH_EVERY = 60_000
const IDLE_AFTER = 5 * 60_000 // 和流量統計一樣，超過這麼久沒動作就不算停留

// 還沒存進資料庫的部分。放在元件外，離開街道時沒送成功的，下次進來再補送
let pending = { user: '', ms: 0, sausages: 0 }
// 最近一次存檔，讓剛離開街道就打開的個人頁面等它存完再讀
let saving: Promise<void> = Promise.resolve()

/** 等剛離開街道的那次存檔完成 */
export const streetSaved = () => saving

/** 在街道頁面呼叫：計時並定期存檔。total 是 null 代表還在載入或尚未執行 0033 */
export function useStreetRecorder(userId: string, accessToken: string | undefined) {
  const [total, setTotal] = useState<StreetStats | null>(null)
  const token = useRef(accessToken)
  useEffect(() => {
    token.current = accessToken
  }, [accessToken])

  const show = useRef<() => void>(() => {})

  useEffect(() => {
    if (pending.user !== userId) pending = { user: userId, ms: 0, sausages: 0 }
    const mine = pending
    let saved: StreetStats | null = null
    let sending = { seconds: 0, sausages: 0 }
    let alive = true
    let off = false
    let busy = false
    let last = Date.now()
    let active = last
    let flushed = last

    show.current = () => {
      if (!alive || !saved) return
      setTotal({
        seconds: saved.seconds + sending.seconds + Math.floor(mine.ms / 1000),
        sausages: saved.sausages + sending.sausages + mine.sausages,
      })
    }

    const accrue = () => {
      const now = Date.now()
      // 分頁在背景或電腦睡眠時計時器會停，所以一次最多算兩個間隔
      if (now - active <= IDLE_AFTER) mine.ms += Math.min(now - last, TICK * 2)
      last = now
    }

    const send = async () => {
      // 前一次還沒回來就先等；沒送出的會留到下一次
      if (off || !token.current || busy) return
      busy = true
      flushed = Date.now()
      const part = { seconds: Math.floor(mine.ms / 1000), sausages: mine.sausages }
      sending = part
      mine.ms -= part.seconds * 1000
      mine.sausages -= part.sausages
      let ok = false
      try {
        // keepalive：關閉分頁時也送得出去
        const r = await fetch(`${supabaseUrl}/rest/v1/rpc/street_report`, {
          method: 'POST',
          keepalive: true,
          headers: {
            apikey: supabaseAnonKey,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token.current}`,
          },
          body: JSON.stringify({ p_seconds: part.seconds, p_sausages: part.sausages }),
        })
        if (r.status === 404) off = true // 還沒執行 0033，不要一直重試
        ok = r.ok
        if (ok) saved = ((await r.json()) as StreetStats[])[0] ?? saved
      } catch {
        // 斷線：下面會把這次的量放回去
      }
      if (!ok) {
        mine.ms += part.seconds * 1000
        mine.sausages += part.sausages
      }
      sending = { seconds: 0, sausages: 0 }
      busy = false
      show.current()
    }

    const flush = () => {
      saving = Promise.all([saving, send()]).then(() => {})
    }

    const touch = () => {
      const now = Date.now()
      if (now - active > IDLE_AFTER) last = now // 發呆回來，從現在開始重新計時
      active = now
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        last = Date.now()
        return
      }
      accrue()
      flush()
    }
    const onLeave = () => {
      if (document.visibilityState === 'visible') accrue()
      flush()
    }

    // 先回報一次，讓伺服器從現在開始計時並拿到目前累計
    flush()
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      accrue()
      show.current()
      if (Date.now() - flushed >= FLUSH_EVERY) flush()
    }, TICK)
    const inputs = ['pointerdown', 'pointermove', 'keydown', 'touchmove'] as const
    for (const type of inputs) window.addEventListener(type, touch, { passive: true, capture: true })
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pagehide', onLeave)
    return () => {
      onLeave()
      alive = false
      clearInterval(timer)
      for (const type of inputs) window.removeEventListener(type, touch, { capture: true })
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pagehide', onLeave)
    }
  }, [userId])

  const eat = useCallback(() => {
    pending.sausages += 1
    show.current()
  }, [])

  return { total, eat }
}

/** 某個人的街道紀錄（只讀得到自己的）。null＝載入中或尚未執行 0033 */
export function useStreetStats(userId: string | undefined) {
  const [stats, setStats] = useState<StreetStats | null>(null)
  useEffect(() => {
    if (!userId) return
    let alive = true
    void (async () => {
      await saving
      const { data, error } = await supabase
        .from('street_stats')
        .select('seconds, sausages')
        .eq('user_id', userId)
        .maybeSingle()
      if (alive && !error) setStats((data as StreetStats | null) ?? { seconds: 0, sausages: 0 })
    })()
    return () => {
      alive = false
    }
  }, [userId])
  return stats
}
