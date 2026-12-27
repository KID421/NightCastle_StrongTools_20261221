import { useCallback, useEffect, useRef, useState } from 'react'
import { Images } from 'lucide-react'
import { uploadThumb } from '../../lib/receipts'
import { supabase } from '../../lib/supabase'
import { useUI } from '../../lib/ui'

type Photo = { bucket: string; name: string }

/** 幫 0056 之前上傳的圖片補縮圖，在管理員的瀏覽器裡處理 */
export default function ThumbSettings() {
  const { toast } = useUI()
  const [todo, setTodo] = useState<Photo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<number | null>(null)
  const alive = useRef(true)

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('photos_without_thumb')
    if (!alive.current) return
    const missing = error && ['PGRST202', '42883'].includes(error.code)
    setError(error ? (missing ? '請先在 Supabase 執行 0056_photo_thumbs' : error.message) : null)
    if (!error) setTodo((data as Photo[]) ?? [])
  }, [])

  useEffect(() => {
    alive.current = true
    void load()
    return () => {
      alive.current = false
    }
  }, [load])

  const run = async () => {
    if (!todo?.length) return
    const queue = [...todo]
    let failed = 0
    setDone(0)
    const worker = async () => {
      for (let p = queue.shift(); p && alive.current; p = queue.shift()) {
        try {
          const { data, error } = await supabase.storage.from(p.bucket).download(p.name)
          if (error) throw error
          if (!(await uploadThumb(p.name, data, p.bucket))) failed++
        } catch {
          failed++
        }
        if (alive.current) setDone((n) => (n ?? 0) + 1)
      }
    }
    // 一次三張，避免手機記憶體不夠
    await Promise.all([worker(), worker(), worker()])
    if (!alive.current) return
    setDone(null)
    toast(failed ? `完成，有 ${failed} 張沒有補成功，會繼續顯示原圖` : '縮圖都補好了', failed ? 'error' : undefined)
    void load()
  }

  const running = done !== null
  return (
    <div className="panel settings-block">
      <div className="settings-row">
        <span className="settings-icon">
          <Images size={18} />
        </span>
        <div className="settings-text">
          <strong>圖片縮圖</strong>
          <small className="muted">
            {running
              ? `處理中 ${done}／${todo?.length ?? 0}，請先不要離開這一頁`
              : todo === null
                ? '新上傳的圖片會自動做縮圖，舊圖片可以在這裡補'
                : todo.length
                  ? `還有 ${todo.length} 張舊圖片沒有縮圖，補好後列表會載入得更快`
                  : '所有圖片都有縮圖了'}
          </small>
        </div>
        <button onClick={run} disabled={running || !todo?.length}>
          {running ? '處理中…' : '補縮圖'}
        </button>
      </div>
      {error && <p className="error small-text">{error}</p>}
    </div>
  )
}
