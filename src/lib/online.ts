import { useEffect, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from './supabase'

/** joining：連線中；joined：已連上；denied：沒有權限（多半是還沒執行 0029） */
export type ChannelState = 'joining' | 'joined' | 'denied'

// 同名頻道要等上一個完全關閉才能重開，不然會拿到正在關閉的那一個
const closing = new Map<string, Promise<unknown>>()

/** 加入私人頻道（權限見 0029），回傳離開用的函式 */
export function joinPrivate(
  topic: string,
  userId: string,
  setup: (channel: RealtimeChannel) => void,
  onState: (state: ChannelState, channel: RealtimeChannel) => void,
  /** false＝只收不送，也不出現在在線名單 */
  presence = true,
) {
  let left = false
  let channel: RealtimeChannel | undefined
  const close = (c: RealtimeChannel) => closing.set(topic, supabase.removeChannel(c))

  void (async () => {
    await closing.get(topic)
    await supabase.realtime.setAuth()
    if (left) return
    const c = supabase.channel(topic, { config: presence ? { private: true, presence: { key: userId } } : { private: true } })
    channel = c
    setup(c)
    c.subscribe((status, err) => {
      if (left) return
      if (status === 'SUBSCRIBED') {
        if (presence) void c.track({ at: Date.now() })
        onState('joined', c)
      } else if (status === 'CHANNEL_ERROR' && /unauthorized|permission/i.test(err?.message ?? '')) {
        // 沒有權限時不要一直重試；斷線則交給 supabase-js 自動重連
        left = true
        close(c)
        onState('denied', c)
      } else {
        onState('joining', c)
      }
    })
  })()

  return () => {
    if (left) return
    left = true
    if (channel) close(channel)
  }
}

/** 正在使用平台的成員 id（含自己） */
export function useOnline(userId: string | undefined) {
  const [ids, setIds] = useState<string[]>([])
  useEffect(() => {
    if (!userId) return
    return joinPrivate(
      'nc-online',
      userId,
      (c) => c.on('presence', { event: 'sync' }, () => setIds(Object.keys(c.presenceState()).sort())),
      (state) => {
        if (state === 'denied') setIds([])
      },
    )
  }, [userId])
  return ids
}
