import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react'
import BrandIcon from '../../components/BrandIcon'
import { formatDateTime } from '../../lib/date'
import { supabase } from '../../lib/supabase'
import { useUI } from '../../lib/ui'

interface YoutubeState {
  has_key: boolean
  last_ok_at: string | null
  error: string | null
}

/** 官網熱門影片的 API 金鑰與更新狀態（0054）。金鑰存進資料庫後網站就讀不到了 */
export default function YoutubeSettings() {
  const { toast, confirm } = useUI()
  const [s, setS] = useState<YoutubeState | null>(null)
  const [missing, setMissing] = useState(false)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data } = await supabase.from('youtube_sync').select('has_key,last_ok_at,error').maybeSingle()
    setS(data as YoutubeState | null)
    setMissing(!data)
  }, [])
  useEffect(() => void load(), [load])

  const run = async (newKey?: string) => {
    setBusy(true)
    const { data, error } = await supabase.rpc('sync_youtube', newKey === undefined ? {} : { p_key: newKey })
    const r = data as { ok: boolean; videos?: number; error?: string } | null
    if (error || !r?.ok) toast(error?.message ?? r?.error ?? '更新失敗', 'error')
    else toast(newKey === '' ? '已移除金鑰' : `更新完成，共 ${r.videos} 部影片`)
    if (!error) setKey('')
    await load()
    setBusy(false)
  }

  return (
    <div className="panel settings-block">
      <div className="settings-row">
        <span className="settings-icon">
          <BrandIcon name="youtube" size={18} />
        </span>
        <div className="settings-text">
          <strong>YouTube 影片</strong>
          <small className="muted">每天晚上 8 點半讀取夜城頻道的公開影片，官網首頁顯示觀看次數最多的幾部</small>
        </div>
      </div>
      {missing ? (
        <p className="muted small-text">請先在 Supabase 執行 0054_youtube 的 SQL。</p>
      ) : (
        s && (
          <>
            {s.error ? (
              <p className="error small-text dc-status">
                <XCircle size={15} /> {s.error}
              </p>
            ) : s.has_key && s.last_ok_at ? (
              <p className="small-text dc-status">
                <CheckCircle2 size={15} className="pos" /> 運作中，上次更新 {formatDateTime(s.last_ok_at)}
              </p>
            ) : (
              <p className="muted small-text">還沒填 API 金鑰，官網目前顯示頻道最新的影片。</p>
            )}
            <details className="howto" open={!s.has_key}>
              <summary>怎麼拿到免費的 API 金鑰？</summary>
              <ol>
                <li>
                  到{' '}
                  <a
                    className="link"
                    href="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    Google Cloud 的 YouTube Data API v3
                  </a>
                  ，選一個專案（沒有就新增），按「啟用」。
                </li>
                <li>
                  到{' '}
                  <a
                    className="link"
                    href="https://console.cloud.google.com/apis/credentials"
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    憑證
                  </a>
                  頁，按「建立憑證」→「API 金鑰」。API 限制只勾 YouTube Data API v3，應用程式限制選「無」。
                </li>
                <li>複製金鑰貼到下面，按「儲存並更新」。金鑰不要貼到聊天室。</li>
              </ol>
            </details>
            <input
              type="password"
              autoComplete="off"
              aria-label="YouTube API 金鑰"
              value={key}
              placeholder={s.has_key ? '已儲存金鑰。要更換時貼上新的' : '貼上 API 金鑰'}
              onChange={(e) => setKey(e.target.value)}
            />
            <div className="row-left wrap">
              {(key.trim() || !s.has_key) && (
                <button onClick={() => run(key.trim())} disabled={busy || !key.trim()}>
                  {busy ? '更新中…' : '儲存並更新'}
                </button>
              )}
              {s.has_key && !key.trim() && (
                <>
                  <button className="ghost" onClick={() => run()} disabled={busy}>
                    <RefreshCw size={15} className={busy ? 'spin' : ''} /> {busy ? '更新中…' : '立即更新'}
                  </button>
                  <button
                    className="ghost"
                    disabled={busy}
                    onClick={async () => {
                      if (await confirm({ title: '移除 API 金鑰？', body: '熱門影片會停止更新，30 天後改為顯示頻道最新的影片。' })) void run('')
                    }}
                  >
                    移除金鑰
                  </button>
                </>
              )}
            </div>
          </>
        )
      )}
    </div>
  )
}
