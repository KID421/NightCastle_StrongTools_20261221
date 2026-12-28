import { useEffect, useState } from 'react'
import { Server } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useUI } from '../../lib/ui'

/** 夜城 Discord 伺服器 ID：成員登入時用來抓伺服器暱稱與頭像 */
export default function GuildSettings() {
  const { toast } = useUI()
  const [gid, setGid] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const ok = gid === '' || /^\d{15,22}$/.test(gid)

  useEffect(() => {
    supabase
      .from('app_settings')
      .select('discord_guild_id')
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) toast(`讀取伺服器設定失敗：${error.message}（請先執行 0014 的 SQL）`, 'error')
        setGid((data as { discord_guild_id: string | null } | null)?.discord_guild_id ?? '')
        setLoaded(true)
      })
  }, [toast])

  const save = async () => {
    if (!ok) return
    setSaving(true)
    const { error } = await supabase
      .from('app_settings')
      .update({ discord_guild_id: gid || null, updated_at: new Date().toISOString() })
      .eq('id', true)
    setSaving(false)
    if (error) toast(error.message, 'error')
    else toast('已儲存伺服器 ID，夥伴下次登入時會更新成伺服器暱稱')
  }

  return (
    <div className="panel settings-block">
      <div className="settings-row">
        <span className="settings-icon">
          <Server size={18} />
        </span>
        <div className="settings-text">
          <strong>夜城 Discord 伺服器</strong>
          <small className="muted">設定後，夥伴登入時名字和頭像會自動改用他在夜城伺服器裡的暱稱與伺服器頭像</small>
        </div>
      </div>
      <label className="prop-label" htmlFor="guild-id">
        伺服器 ID
      </label>
      <div className="row-left">
        <input
          id="guild-id"
          className="grow"
          inputMode="numeric"
          placeholder="例：1234567890123456789"
          disabled={!loaded}
          value={gid}
          onChange={(e) => setGid(e.target.value.replace(/[^\d]/g, ''))}
        />
        <button onClick={save} disabled={saving || !ok || !loaded}>
          {saving ? '儲存中…' : '儲存'}
        </button>
      </div>
      {!ok && <p className="error small-text">伺服器 ID 是 15～22 位數字</p>}
      <details className="howto">
        <summary>怎麼取得伺服器 ID？</summary>
        <ol>
          <li>Discord「使用者設定」→「進階」→ 打開「開發者模式」。</li>
          <li>在左側夜城伺服器的圖示上按右鍵 →「複製伺服器 ID」。</li>
          <li>貼到上面按儲存。</li>
        </ol>
        <p className="muted small-text">
          夥伴每次開啟網站時，夜城機器人會查他在伺服器裡的暱稱與頭像並更新，不用重新登入。需要先完成下面的「Discord
          同步」機器人設定；還沒設定時，只有登入那一刻會更新。
        </p>
      </details>
    </div>
  )
}
