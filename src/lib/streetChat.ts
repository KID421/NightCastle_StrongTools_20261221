import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { joinPrivate } from './online'

/** 街道聊天（0060）。發言由資料庫檢查後廣播，內容只留 24 小時 */
export interface ChatLine {
  id: number
  user_id: string
  name: string | null
  body: string
  created_at: string
}

export const CHAT_MAX = 100
const KEEP = 60

/** ready：undefined＝讀取中，false＝還沒執行 0060 */
export function useStreetChat(userId: string, onLine: (line: ChatLine) => void, onGone: (line: ChatLine) => void, onTag: (game: unknown) => void, onFloor: () => void, onAvatar: () => void, onDoll: () => void) {
  const [lines, setLines] = useState<ChatLine[]>([])
  const [ready, setReady] = useState<boolean>()
  const seen = useRef(new Map<number, ChatLine>())
  const call = useRef({ onLine, onGone, onTag, onFloor, onAvatar, onDoll })
  useEffect(() => {
    call.current = { onLine, onGone, onTag, onFloor, onAvatar, onDoll }
  })

  /** 自己送出的會從回傳值和廣播各來一次，只算一次 */
  const add = useCallback((l: ChatLine) => {
    if (seen.current.has(l.id)) return
    seen.current.set(l.id, l)
    setLines((old) => [...old, l].sort((a, b) => a.id - b.id).slice(-KEEP))
    call.current.onLine(l)
  }, [])
  const drop = useCallback((id: number) => {
    const l = seen.current.get(id)
    setLines((old) => old.filter((x) => x.id !== id))
    if (l) call.current.onGone(l)
  }, [])

  useEffect(() => {
    let alive = true
    const load = async () => {
      const { data, error } = await supabase.rpc('street_chat_recent')
      if (!alive) return
      if (error) {
        // 暫時連不上時保留原本的內容
        if (error.code === 'PGRST202') setReady(false)
        return
      }
      const list = (data ?? []) as ChatLine[]
      list.forEach((l) => seen.current.set(l.id, l))
      setLines((old) => {
        // 讀取途中收到的新訊息要留著
        const last = list.at(-1)?.id ?? 0
        return [...list, ...old.filter((x) => x.id > last)].slice(-KEEP)
      })
      setReady(true)
    }
    const leave = joinPrivate(
      'nc-street-chat',
      userId,
      (c) =>
        c
          .on('broadcast', { event: 'say' }, ({ payload }) => {
            if (Number.isFinite(payload?.id) && typeof payload.body === 'string' && typeof payload.user_id === 'string') add(payload as ChatLine)
          })
          // 鬼抓人的狀態也由資料庫從這個頻道送（0068）
          .on('broadcast', { event: 'tag' }, ({ payload }) => call.current.onTag(payload))
          // 有人改了開發大樓的樓層（0069）
          .on('broadcast', { event: 'floor' }, () => call.current.onFloor())
          // 有人換了像素角色的造型（0089）
          .on('broadcast', { event: 'doll' }, () => call.current.onDoll())
          // 有人換了自訂角色（0070）
          .on('broadcast', { event: 'avatar' }, () => call.current.onAvatar())
          .on('broadcast', { event: 'unsay' }, ({ payload }) => drop(Number(payload?.id))),
      // 連上（或斷線後重連）時補讀錯過的；被拒絕時也讀一次，才知道是不是還沒執行 0060
      (state) => {
        if (state !== 'joining') void load()
      },
      false,
    )
    return () => {
      alive = false
      leave()
    }
  }, [userId, add, drop])

  const say = useCallback(
    async (text: string) => {
      const { data, error } = await supabase.rpc('street_say', { p_text: text })
      if (error) throw new Error(error.message)
      add(data as ChatLine)
    },
    [add],
  )
  const unsay = useCallback(
    async (id: number) => {
      const { error } = await supabase.rpc('street_unsay', { p_id: id })
      if (error) throw new Error(error.message)
      drop(id)
    },
    [drop],
  )
  return { lines, ready, say, unsay }
}
