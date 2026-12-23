import { useEffect, useState } from 'react'
import { ExternalLink, Globe, LayoutTemplate } from 'lucide-react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useUI } from '../../lib/ui'

const linkFields: { key: string; label: string; placeholder: string }[] = [
  { key: 'discord', label: 'Discord 邀請連結', placeholder: 'https://discord.gg/…' },
  { key: 'instagram', label: 'Instagram', placeholder: 'https://instagram.com/…' },
  { key: 'facebook', label: 'Facebook', placeholder: 'https://facebook.com/…' },
  { key: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/@…' },
  { key: 'website', label: '其他網站', placeholder: 'https://…' },
  { key: 'email', label: '聯絡 Email', placeholder: 'hello@example.com' },
]

/** 公開官網的文字與連結 */
export default function SiteSettings() {
  const { toast } = useUI()
  const [title, setTitle] = useState('夜城')
  const [tagline, setTagline] = useState('')
  const [about, setAbout] = useState('')
  const [links, setLinks] = useState<Record<string, string>>({})
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    supabase
      .from('app_settings')
      .select('site_title,site_tagline,site_about,site_links')
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) return toast(`讀取官網設定失敗：${error.message}（請先執行 0019 的 SQL）`, 'error')
        const d = data as {
          site_title: string
          site_tagline: string | null
          site_about: string | null
          site_links: Record<string, string>
        } | null
        setTitle(d?.site_title ?? '夜城')
        setTagline(d?.site_tagline ?? '')
        setAbout(d?.site_about ?? '')
        setLinks(d?.site_links ?? {})
        setLoaded(true)
      })
  }, [toast])

  const save = async () => {
    const clean: Record<string, string> = {}
    for (const f of linkFields) {
      const v = (links[f.key] ?? '').trim()
      if (!v) continue
      if (f.key === 'email' ? !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) : !/^https?:\/\//.test(v))
        return toast(`${f.label} 格式不正確`, 'error')
      clean[f.key] = v
    }
    setSaving(true)
    const { error } = await supabase
      .from('app_settings')
      .update({
        site_title: title.trim() || '夜城',
        site_tagline: tagline.trim() || null,
        site_about: about.trim() || null,
        site_links: clean,
        updated_at: new Date().toISOString(),
      })
      .eq('id', true)
    setSaving(false)
    if (error) toast(error.message, 'error')
    else toast('已更新官網')
  }

  return (
    <div className="panel settings-block">
      <div className="settings-row">
        <span className="settings-icon">
          <Globe size={18} />
        </span>
        <div className="settings-text">
          <strong>公開官網</strong>
          <small className="muted">
            沒登入的訪客打開網站會看到官網。活動要在「編輯活動專案」勾「公開到官網」，文章、問卷、投票也要在編輯時勾「公開到官網」才會出現。
          </small>
        </div>
        <Link to="/site-editor" className="small button-like primary">
          <LayoutTemplate size={14} /> 可視化編輯
        </Link>
        <Link to="/site" className="ghost small button-like">
          <ExternalLink size={14} /> 預覽
        </Link>
      </div>
      <div className="props">
        <span className="prop-label">名稱</span>
        <input value={title} disabled={!loaded} maxLength={40} onChange={(e) => setTitle(e.target.value)} />
        <span className="prop-label">標語</span>
        <input
          value={tagline}
          disabled={!loaded}
          maxLength={80}
          placeholder="例：台灣遊戲人的夜間基地"
          onChange={(e) => setTagline(e.target.value)}
        />
      </div>
      <span className="prop-label">關於我們</span>
      <textarea
        rows={4}
        value={about}
        disabled={!loaded}
        placeholder="介紹夜城是什麼樣的社群、平常辦哪些活動…"
        onChange={(e) => setAbout(e.target.value)}
      />
      <div className="props">
        {linkFields.map((f) => (
          <label key={f.key} className="contents">
            <span className="prop-label">{f.label}</span>
            <input
              value={links[f.key] ?? ''}
              disabled={!loaded}
              placeholder={f.placeholder}
              onChange={(e) => setLinks((l) => ({ ...l, [f.key]: e.target.value }))}
            />
          </label>
        ))}
      </div>
      <div className="row-left">
        <button onClick={save} disabled={saving || !loaded}>
          {saving ? '儲存中…' : '儲存官網設定'}
        </button>
      </div>
    </div>
  )
}
