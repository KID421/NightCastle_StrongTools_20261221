import { useEffect, useState } from 'react'
import { ymd } from './date'
import { supabase } from './supabase'
import type { SiteData } from '../pages/public/SiteCards'

export interface OpenEvent {
  /** 公開到官網的活動才有 */
  id?: string
  slug: string
  name: string
  starts_on: string | null
  ends_on: string | null
  location: string | null
  location_url?: string | null
  color: string
}

/** 這台裝置最後看過的報名頁：有些活動只給連結、不列在公開清單，看過的人才回得去 */
const KEY = 'nc_last_event'
export const rememberEvent = (slug: string) => {
  try {
    localStorage.setItem(KEY, slug.toLowerCase())
  } catch {
    // 無痕模式等情況存不了，只是少一個連結
  }
}
const lastEvent = () => {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

/** 報名頁開著的活動：公開的活動，加上這台裝置最後看過的那一場。沒登入也能用，未公開的活動不會列出 */
export function useOpenEvents(enabled = true): OpenEvent[] {
  const [events, setEvents] = useState<OpenEvent[]>([])
  useEffect(() => {
    if (!enabled) return
    let alive = true
    const load = async () => {
      const last = lastEvent()
      const [site, seen] = await Promise.all([
        supabase.rpc('public_site'),
        last ? supabase.rpc('public_event', { p_slug: last }) : null,
      ])
      const list: OpenEvent[] = ((site.data as SiteData | null)?.upcoming ?? []).flatMap((e) =>
        e.reg_slug ? [{ ...e, slug: e.reg_slug }] : [],
      )
      // 報名頁已經關閉時是空的；辦完的活動不用再列
      const e = seen?.data as Omit<OpenEvent, 'slug'> | null | undefined
      const day = e?.ends_on ?? e?.starts_on
      if (last && e && (!day || day >= ymd(new Date())) && !list.some((x) => x.slug === last)) list.unshift({ ...e, slug: last })
      if (alive) setEvents(list)
    }
    void load()
    return () => {
      alive = false
    }
  }, [enabled])
  return enabled ? events : []
}
