import { useEffect, useState } from 'react'
import { ExternalLink, Globe, LayoutTemplate } from 'lucide-react'
import { Link } from 'react-router-dom'
import { siteLinks } from '../../lib/siteLinks'
import { supabase } from '../../lib/supabase'
import { useUI } from '../../lib/ui'
import MdPreview from '../../components/MdPreview'

/** 公開官網的文字與連結 */
export default function SiteSettings() {
  const { toast } = useUI()
  const [title, setTitle] = useState('夜城')
  const [tagline, setTagline] = useState('')
  const [about, setAbout] = useState('')
  const [links, setLinks] = useState<Record<string, string>>({})
  // 官網有沒有對外開放；null＝讀取中或還沒執行 0076
  const [siteOpen, setSiteOpen] = useState<boolean | null>(null)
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

  useEffect(() => {
    void supabase
      .from('app_settings')
      .select('site_open')
      .maybeSingle()
      .then(({ data }) => setSiteOpen((data as { site_open: boolean } | null)?.site_open ?? null))
  }, [])

  const saveOpen = async (v: boolean) => {
    setSiteOpen(v)
    const { error } = await supabase
      .from('app_settings')
      .update({ site_open: v, updated_at: new Date().toISOString() })
      .eq('id', true)
    if (error) {
      setSiteOpen(!v)
      return toast(error.message, 'error')
    }
    toast(v ? '官網已對外開放' : '官網已關閉，只有夥伴和管理員看得到')
  }

  const save = async () => {
    const clean: Record<string, string> = {}
    for (const f of siteLinks) {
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
            活動要在「編輯活動專案」勾「公開到官網」，文章、問卷、投票也要在編輯時勾「公開到官網」才會出現。
          </small>
        </div>
        <Link to="/site-editor" className="small button-like primary">
          <LayoutTemplate size={14} /> 可視化編輯
        </Link>
        <Link to="/site" className="ghost small button-like">
          <ExternalLink size={14} /> 預覽
        </Link>
      </div>
      <div className="settings-row">
        <div className="settings-text">
          <strong>對外開放官網</strong>
          <small className="muted">
            關閉時，沒登入的人會看到登入頁，一般成員會到「我的報名」；報名頁、票券和隱私權政策照常。夥伴和管理員都看得到官網。
            {siteOpen === null && '（這個開關要先執行 0076 的 SQL）'}
          </small>
        </div>
        <label className="switch">
          <input
            type="checkbox"
            aria-label="對外開放官網"
            disabled={siteOpen === null}
            checked={siteOpen === true}
            onChange={(e) => saveOpen(e.target.checked)}
          />
          <span />
        </label>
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
      <MdPreview text={about} />
      <div className="props">
        {siteLinks.map((f) => (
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
