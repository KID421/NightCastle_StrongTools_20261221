import { useEffect, useRef } from 'react'
import { supabase } from './supabase'

/** 訂閱資料表變動（需在 Supabase 開啟 Realtime，見 0006），有變動就呼叫 onChange */
export function useRealtime(table: string, onChange: () => void) {
  const cb = useRef(onChange)
  useEffect(() => {
    cb.current = onChange
  })
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const channel = supabase
      .channel(`rt-${table}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        // 合併短時間內的多筆變動，避免一直重新載入
        clearTimeout(timer)
        timer = setTimeout(() => cb.current(), 250)
      })
      .subscribe()
    return () => {
      clearTimeout(timer)
      void supabase.removeChannel(channel)
    }
  }, [table])
}
