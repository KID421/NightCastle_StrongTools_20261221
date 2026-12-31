import { useCallback, useEffect, useState } from 'react'
import { supabase, type ProjectPost } from './supabase'
import { useRealtime } from './realtime'

export type Notice = Pick<ProjectPost, 'id' | 'title' | 'body' | 'pinned' | 'happened_on'>

/** 霓虹街區公告板的內容：平台的「最新消息」。讀不到時公告板只留標題，街道照常使用 */
export function useStreetNotices() {
  const [notices, setNotices] = useState<Notice[]>([])
  const load = useCallback(async () => {
    const { data } = await supabase
      .from('project_posts')
      .select('id, title, body, pinned, happened_on')
      .is('project_id', null)
      .order('pinned', { ascending: false })
      .order('happened_on', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(12)
    if (data) setNotices(data as Notice[])
  }, [])
  useEffect(() => {
    void load()
  }, [load])
  useRealtime('project_posts', load)
  return notices
}

/** 置頂公告只放置頂的；重要公告放其他最新的，都沒有時才放置頂的 */
export function sortNotices(list: Notice[]) {
  const pinned = list.filter((n) => n.pinned)
  const rest = list.filter((n) => !n.pinned)
  return { pinned, news: rest.length ? rest : pinned }
}
