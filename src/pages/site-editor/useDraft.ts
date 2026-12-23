import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import type { Block } from '../../lib/site'

const SAVE_AFTER = 1000
const RETRY_AFTER = 5000

export type SaveState = 'saved' | 'saving' | 'error' | 'conflict'

/** 草稿自動儲存與發布。所有寫入排隊執行，rev 不對代表另一個人或另一個分頁剛改過 */
export function useDraft(blocks: Block[]) {
  const rev = useRef<number | null>(null)
  const saved = useRef<Block[] | null>(null)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const [state, setState] = useState<SaveState>('saved')
  const [error, setError] = useState('')

  const start = useCallback((list: Block[], r: number) => {
    saved.current = list
    rev.current = r
    setState('saved')
  }, [])

  const write = useCallback((fn: 'save_site_draft' | 'publish_site_layout', list: Block[]) => {
    const run = async () => {
      if (rev.current === null) return false
      if (fn === 'save_site_draft' && saved.current === list) return true
      const { data, error } = await supabase.rpc(fn, { p_blocks: list, p_rev: rev.current })
      if (error) {
        const conflict = error.message.includes('site_layout_conflict')
        if (conflict) rev.current = null // 停止自動儲存，等使用者重新載入
        setError(error.message)
        setState(conflict ? 'conflict' : 'error')
        return false
      }
      rev.current = data as number
      saved.current = list
      setState('saved')
      return true
    }
    const p = queue.current.then(run, run)
    queue.current = p
    return p
  }, [])

  // 停下來一秒就存草稿；失敗的話過幾秒再試
  useEffect(() => {
    if (rev.current === null) return
    // 改了又復原，回到已經存好的內容
    if (saved.current === blocks) return setState('saved')
    if (state !== 'error') setState('saving')
    const t = setTimeout(() => void write('save_site_draft', blocks), SAVE_AFTER)
    const retry = setInterval(() => void write('save_site_draft', blocks), RETRY_AFTER)
    return () => {
      clearTimeout(t)
      clearInterval(retry)
    }
    // state 只影響顯示，不重新計時
    // eslint-disable-next-line react/exhaustive-deps
  }, [blocks, write])

  // 還沒存好就關閉分頁時提醒
  useEffect(() => {
    if (state === 'saved') return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [state])

  const save = useCallback((list: Block[]) => write('save_site_draft', list), [write])
  const publish = useCallback((list: Block[]) => write('publish_site_layout', list), [write])
  return { state, error, start, save, publish }
}
