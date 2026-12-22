import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

export type WorkStatus = 'pending' | 'approved' | 'rejected'

/** 作品牆的作品（0041） */
export interface Work {
  id: string
  author_id: string | null
  title: string
  tagline: string | null
  description: string | null
  credits: string | null
  project_id: string | null
  event_name: string | null
  play_url: string | null
  video_url: string | null
  repo_url: string | null
  cover: string | null
  photos: string[]
  status: WorkStatus
  review_note: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  created_at: string
  updated_at: string
}

/** 卡片需要的內容，也是官網清單 public_works() 回傳的格式 */
export interface WorkSummary {
  id: string
  title: string
  tagline: string | null
  credits: string | null
  cover: string | null
  author: string | null
  event: string | null
}

/** 單件作品的完整內容，官網由 public_work() 回傳 */
export interface WorkDetail extends WorkSummary {
  /** 活動有公開到官網才有 */
  event_id?: string | null
  description: string | null
  photos: string[]
  play_url: string | null
  video_url: string | null
  repo_url: string | null
}

export const MAX_WORK_PHOTOS = 6

export const workStatus: Record<WorkStatus, { label: string; tone: string }> = {
  pending: { label: '待審核', tone: 'warn' },
  approved: { label: '已上架', tone: 'pos' },
  rejected: { label: '需要修改', tone: 'neg' },
}

export const workFolder = (authorId: string, workId: string) => `works/${authorId}/${workId}`

/** 官網的作品清單；還沒執行 0041 時 works 是 null、missing 是 true */
export function usePublicWorks(limit?: number) {
  const [works, setWorks] = useState<WorkSummary[] | null>(null)
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    supabase.rpc('public_works', limit ? { p_limit: limit } : {}).then(({ data, error }) => {
      if (error) return setMissing(true)
      setWorks((data as WorkSummary[] | null) ?? [])
    })
  }, [limit])
  return { works, missing }
}

/** 投稿時可以選的夜城 Game Jam */
export function useWorkEvents() {
  const [events, setEvents] = useState<{ id: string; name: string }[]>([])
  const load = useCallback(async () => {
    const { data } = await supabase.rpc('work_events')
    setEvents((data as { id: string; name: string }[] | null) ?? [])
  }, [])
  useEffect(() => {
    void load()
  }, [load])
  return events
}

/** YouTube 網址換成可以內嵌播放的網址，不是 YouTube 就回傳 null */
export function youtubeEmbed(url: string | null): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^(www|m)\./, '')
    const id =
      host === 'youtu.be'
        ? u.pathname.slice(1)
        : host === 'youtube.com'
          ? (u.searchParams.get('v') ?? /^\/(?:shorts|embed|live)\/([^/]+)/.exec(u.pathname)?.[1])
          : null
    return id && /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null
  } catch {
    return null
  }
}

/** 整理使用者貼的網址：沒寫 https:// 就補上；格式不對丟出錯誤 */
export function cleanUrl(value: string, label: string): string | null {
  const t = value.trim()
  if (!t) return null
  const full = /^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[^/]+:\d/.test(t) ? t : `https://${t}`
  let u: URL
  try {
    u = new URL(full)
  } catch {
    throw new Error(`${label}的網址格式不正確`)
  }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) throw new Error(`${label}的網址格式不正確`)
  return u.href
}
