import { useEffect, useState } from 'react'
import { supabase } from './supabase'

export interface Video {
  id: string
  title: string
  thumbnail: string | null
  published_at: string
  seconds: number
  views: number
  embeddable: boolean
}

/** 夜城頻道的熱門影片（0054），每天更新。沒執行 0054 或讀取失敗時是 null */
export function useYoutube() {
  const [data, setData] = useState<{ channel_id: string; videos: Video[] } | null>(null)
  useEffect(() => {
    supabase.rpc('public_youtube').then(({ data }) => setData((data as { channel_id: string; videos: Video[] } | null) ?? null))
  }, [])
  return data
}

/** 125 → 2:05，3725 → 1:02:05 */
export function videoLength(seconds: number) {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor(seconds / 60) % 60
  const s = String(seconds % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

/** 1234 → 1,234；56789 → 5.7萬 */
export const viewCount = (n: number) =>
  n < 10000 ? n.toLocaleString('zh-TW') : `${(n / 10000).toLocaleString('zh-TW', { maximumFractionDigits: 1 })}萬`
