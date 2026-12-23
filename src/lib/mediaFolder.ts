import { useEffect, useState } from 'react'
import { supabase } from './supabase'

/**
 * 活動雲端（0049）：網址只存在資料庫，RLS 限制只有管理員讀得到。
 * 程式庫與前端程式都是公開的，不要把網址寫進程式碼。
 */
const CHANGED = 'nc:media-folder'

export async function loadMediaFolder() {
  const { data, error } = await supabase.from('notify_settings').select('media_folder_url').maybeSingle()
  return { url: (data as { media_folder_url: string | null } | null)?.media_folder_url ?? null, error }
}

export async function saveMediaFolder(url: string | null) {
  const { data, error } = await supabase
    .from('notify_settings')
    .update({ media_folder_url: url, updated_at: new Date().toISOString() })
    .eq('id', true)
    .select('id')
  if (error) return error.message
  if (!data?.length) return '沒有儲存成功，請確認你是管理員'
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: url }))
  return null
}

/** 選單用；不是管理員就不查詢 */
export function useMediaFolder(isAdmin: boolean) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!isAdmin) return setUrl(null)
    let live = true
    void loadMediaFolder().then((r) => live && setUrl(r.url))
    const onChange = (e: Event) => setUrl((e as CustomEvent<string | null>).detail)
    window.addEventListener(CHANGED, onChange)
    return () => {
      live = false
      window.removeEventListener(CHANGED, onChange)
    }
  }, [isAdmin])
  return url
}
