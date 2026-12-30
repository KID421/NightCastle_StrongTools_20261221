import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { IdCard } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'
import { useUI } from '../lib/ui'

/** 個人頁面的「夜城名片」：設定頭銜、打開名片（只有管理員） */
export default function CardSettings() {
  const { profile, refreshProfile } = useAuth()
  const { toast } = useUI()
  const saved = profile?.card_title ?? ''
  const [title, setTitle] = useState(saved)
  const [saving, setSaving] = useState(false)
  if (!profile) return null

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const value = title.trim()
    setSaving(true)
    const { error } = await supabase.from('profiles').update({ card_title: value || null }).eq('id', profile.id)
    if (!error) {
      setTitle(value)
      await refreshProfile()
    }
    setSaving(false)
    if (!error) toast('已儲存頭銜')
    else if (/card_title/.test(error.message)) toast('頭銜還沒啟用，請先執行 0088_card_title 的 SQL', 'error')
    else toast(error.message, 'error')
  }

  return (
    <div className="panel">
      <div className="panel-head">
        <h3>夜城名片</h3>
      </div>
      <form className="card-title-form" onSubmit={save}>
        <label htmlFor="card-title">頭銜</label>
        <div>
          <input
            id="card-title"
            value={title}
            maxLength={24}
            placeholder="例：夜城創辦人"
            onChange={(e) => setTitle(e.target.value)}
          />
          <button className="ghost" disabled={saving || title.trim() === saved}>
            {saving ? '儲存中…' : '儲存頭銜'}
          </button>
        </div>
        <small className="muted">顯示在名片的名字下面，沒填會顯示「管理員」。</small>
      </form>
      <Link to="/card" className="button-like primary">
        <IdCard size={16} /> 打開夜城名片
      </Link>
    </div>
  )
}
