import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import type { Zone, ZoneSpot } from './streetZones'

export type Feed = 'none' | 'events' | 'news' | 'updates' | 'polls' | 'surveys' | 'works' | 'videos'
export type SpotAudience = 'auto' | 'community' | 'staff' | 'off'

/** 街上的 Discord 頻道佈告欄（0061）。伺服器依身分過濾過，拿不到自己不該看到的 */
export interface StreetSpot extends ZoneSpot {
  sort: number
  intro: string
  links: { title: string; url: string }[]
  feed: Feed
  locked: boolean
  nsfw: boolean
  url: string | null
  /** 以下只有管理員拿得到 */
  audience?: SpotAudience
  own_url?: string | null
  channel_id?: string | null
}

export const feedNames: Record<Feed, string> = {
  none: '不顯示',
  events: '近期活動',
  news: '最新文章',
  updates: '平台更新',
  polls: '進行中的投票',
  surveys: '開放中的問卷',
  works: '成員作品',
  videos: 'YouTube 影片',
}
export const audienceNames: Record<SpotAudience, string> = {
  auto: '自動（上鎖或限制級只給夥伴）',
  community: '所有成員',
  staff: '夥伴與管理員',
  off: '先收起來（只有管理員看得到）',
}
export const zoneNames: Record<Zone, string> = {
  plaza: '進城後第一區',
  harbor: '第二區（貓貓大樓西側）',
  park: '第三區（貓貓大樓東側）',
  guild: '第四區（市集前）',
  maomao: '貓貓大樓（第一個是大門的介紹）',
}

export function useStreetSpots() {
  const [spots, setSpots] = useState<StreetSpot[]>([])
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(async () => {
    const { data, error } = await supabase.rpc('street_spot_list')
    setError(error ? (error.code === 'PGRST202' ? '請先執行 0061 的 SQL' : error.message) : null)
    if (!error) setSpots((data as StreetSpot[]) ?? [])
  }, [])
  useEffect(() => {
    void reload()
  }, [reload])
  return { spots, error, reload }
}
