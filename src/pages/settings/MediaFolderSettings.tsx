import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ExternalLink, FolderOpen } from 'lucide-react'
import { loadMediaFolder, saveMediaFolder } from '../../lib/mediaFolder'
import { useUI } from '../../lib/ui'

/** 活動雲端：存放活動照片、影片的資料夾連結，只有管理員看得到 */
export default function MediaFolderSettings() {
  const { toast } = useUI()
  const location = useLocation()
  const box = useRef<HTMLDivElement>(null)
  const [url, setUrl] = useState('')
  const [saved, setSaved] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const value = url.trim()
  const ok = value === '' || /^https:\/\/\S+$/.test(value)

  useEffect(() => {
    void loadMediaFolder().then((r) => {
      if (r.error) return setError(`讀取失敗：${r.error.message}（請先執行 0049 的 SQL）`)
      setUrl(r.url ?? '')
      setSaved(r.url)
      setLoaded(true)
    })
  }, [])

  // 還沒設定時，從左側選單點「活動雲端」會帶到這裡
  useEffect(() => {
    if ((location.state as { focus?: string } | null)?.focus === 'media-folder')
      box.current?.scrollIntoView({ block: 'center' })
  }, [location.key, location.state])

  const save = async () => {
    setSaving(true)
    const message = await saveMediaFolder(value || null)
    setSaving(false)
    if (message) return toast(message, 'error')
    setSaved(value || null)
    toast(value ? '已儲存，左側選單的「活動雲端」會直接打開這個資料夾' : '已清除活動雲端連結')
  }

  return (
    <div className="panel settings-block" ref={box}>
      <div className="settings-row">
        <span className="settings-icon">
          <FolderOpen size={18} />
        </span>
        <div className="settings-text">
          <strong>活動雲端</strong>
          <small className="muted">存放活動資料、照片、影片的雲端資料夾；選單入口與連結只有管理員看得到</small>
        </div>
        {saved && (
          <a className="button-like ghost small" href={saved} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={14} /> 打開
          </a>
        )}
      </div>
      <label className="prop-label" htmlFor="media-folder">
        資料夾連結
      </label>
      <div className="row-left">
        <input
          id="media-folder"
          className="grow"
          type="url"
          placeholder="https://drive.google.com/drive/folders/…"
          autoComplete="off"
          maxLength={500}
          disabled={!loaded}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
        <button onClick={save} disabled={saving || !ok || !loaded || value === (saved ?? '')}>
          {saving ? '儲存中…' : '儲存'}
        </button>
      </div>
      {error && <p className="error small-text">{error}</p>}
      {!ok && <p className="error small-text">請貼上 https:// 開頭的完整連結</p>}
      <p className="muted small-text">
        這裡只控制誰看得到入口。誰能打開資料夾由 Google 雲端的「共用」設定決定，建議設成「限制」，只加入需要的人。
      </p>
    </div>
  )
}
