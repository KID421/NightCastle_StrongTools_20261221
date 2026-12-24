import { useEffect, useState, type FormEvent } from 'react'
import type { AiUsage } from '../../lib/assistant'
import { supabase } from '../../lib/supabase'
import { useUI } from '../../lib/ui'

interface AiSettings {
  enabled: boolean
  instructions: string
  user_daily: number
  total_daily: number
}

export default function SettingsTab() {
  const { toast } = useUI()
  const [s, setS] = useState<AiSettings | null>(null)
  const [used, setUsed] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    void supabase
      .from('ai_settings')
      .select('enabled, instructions, user_daily, total_daily')
      .single()
      .then(({ data, error }) => {
        setError(error?.message ?? null)
        setS(data as AiSettings | null)
      })
    void supabase.rpc('ai_status').then(({ data }) => setUsed((data as AiUsage | null)?.total_used ?? null))
  }, [])

  if (error) return <p className="error">讀取設定失敗：{error}（請先執行 0052 的 SQL）</p>
  if (!s) return <div className="skeleton" style={{ height: 260 }} />

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    const { error } = await supabase.from('ai_settings').update(s).eq('id', true).select('id').single()
    setSaving(false)
    toast(error ? error.message : '已儲存', error ? 'error' : 'success')
  }

  return (
    <form className="panel ai-settings" onSubmit={save}>
      <label className="check">
        <input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} />
        開放提問
      </label>
      <label>
        <span className="prop-label">每人每天幾題（管理員不受限）</span>
        <input type="number" required min={1} max={200} value={s.user_daily} onChange={(e) => setS({ ...s, user_daily: e.target.valueAsNumber || 1 })} />
      </label>
      <label>
        <span className="prop-label">全站每天幾題{used !== null && `（今天用了 ${used} 題）`}</span>
        <input type="number" required min={1} max={10000} value={s.total_daily} onChange={(e) => setS({ ...s, total_daily: e.target.valueAsNumber || 1 })} />
        <small className="muted">Groq 免費方案每個模型每天最多 100 次，預設用兩個模型。資料越長越快用完，建議維持 120 題左右。用完後，工具人 AI 和寵物聊天都會停用到台灣時間午夜 12 點。</small>
      </label>
      <label>
        <span className="prop-label">回答方式（選填）</span>
        <textarea
          rows={5}
          maxLength={1000}
          placeholder="例：稱呼大家為「城民」；問到報名一律附上官網連結"
          value={s.instructions}
          onChange={(e) => setS({ ...s, instructions: e.target.value })}
        />
      </label>
      <div className="modal-actions">
        <button disabled={saving}>{saving ? '儲存中…' : '儲存'}</button>
      </div>
    </form>
  )
}
