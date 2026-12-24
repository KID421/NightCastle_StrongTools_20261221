import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Pencil, Plus, Search } from 'lucide-react'
import { aiAudiences, type AiAudience, type AiDoc } from '../../lib/assistant'
import { formatDateTime } from '../../lib/date'
import { supabase } from '../../lib/supabase'
import { useUI } from '../../lib/ui'
import DocDrawer from './DocDrawer'

/** 餵給 AI 的資料 */
export default function DocsTab() {
  const { toast } = useUI()
  const [params, setParams] = useSearchParams()
  const [docs, setDocs] = useState<AiDoc[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [who, setWho] = useState<AiAudience | ''>('')
  const [open, setOpen] = useState<AiDoc | 'new' | null>(null)
  // 從「大家問了什麼」按「補資料」過來時，先帶入那個問題
  const fromQuestion = params.get('q')
  const asker = params.get('for')

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('ai_docs')
      .select('id, title, content, audience, enabled, updated_at')
      .order('updated_at', { ascending: false })
    setError(error?.message ?? null)
    if (!error) setDocs(data as AiDoc[])
  }, [])
  useEffect(() => {
    void Promise.resolve().then(load)
  }, [load])

  const toggle = async (d: AiDoc) => {
    const { error } = await supabase.from('ai_docs').update({ enabled: !d.enabled }).eq('id', d.id)
    if (error) return toast(error.message, 'error')
    await load()
  }
  const close = () => {
    setOpen(null)
    if (fromQuestion !== null) setParams({ tab: 'docs' }, { replace: true })
  }

  const term = q.trim().toLowerCase()
  const shown = (docs ?? []).filter((d) => (!who || d.audience === who) && (!term || `${d.title}\n${d.content}`.toLowerCase().includes(term)))

  return (
    <>
      <div className="toolbar">
        <label className="search">
          <Search size={15} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜尋資料" aria-label="搜尋資料" />
        </label>
        <select value={who} onChange={(e) => setWho(e.target.value as AiAudience | '')} aria-label="誰能問到">
          <option value="">所有對象</option>
          {Object.entries(aiAudiences).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <span style={{ flex: 1 }} />
        <button disabled={!docs} onClick={() => setOpen('new')}>
          <Plus size={15} /> 新增資料
        </button>
      </div>
      <p className="muted small-text ai-note">
        官網的介紹、社群連結、常見問題等文字區塊和近期活動，AI 會自動讀取最新內容，不用另外新增。資料會送到外部 AI 服務（Groq），請不要放密碼、身分證字號、帳號或成員個資。
      </p>
      {error && <p className="error">讀取資料失敗：{error}（請先執行 0052 的 SQL）</p>}
      {!docs && !error && <div className="skeleton" style={{ height: 200 }} />}
      {docs?.length === 0 && <div className="empty-state">還沒有資料。可以先放常見問題、社群規範、活動須知</div>}
      {docs && docs.length > 0 && shown.length === 0 && <div className="empty-state small">找不到符合的資料</div>}
      <ul className="ai-docs">
        {shown.map((d) => (
          <li key={d.id} className={d.enabled ? '' : 'off'}>
            <div>
              <strong>{d.title}</strong> <span className={`chip ai-${d.audience}`}>{aiAudiences[d.audience]}</span>
              <small className="muted">{d.content.replace(/\s+/g, ' ').slice(0, 90)}</small>
              <small className="muted">
                {d.content.length.toLocaleString('zh-TW')} 字・{formatDateTime(d.updated_at)} 更新
              </small>
            </div>
            <label className="switch" title={d.enabled ? '使用中' : '已停用'}>
              <input type="checkbox" checked={d.enabled} aria-label={`使用「${d.title}」`} onChange={() => void toggle(d)} />
              <span />
            </label>
            <button className="icon-btn" title="編輯" aria-label={`編輯 ${d.title}`} onClick={() => setOpen(d)}>
              <Pencil size={16} />
            </button>
          </li>
        ))}
      </ul>
      {(open || fromQuestion !== null) && (
        <DocDrawer
          key={open && open !== 'new' ? open.id : 'new'}
          doc={open === 'new' ? null : open}
          question={open ? null : fromQuestion}
          initialAudience={!open && asker && asker in aiAudiences ? (asker as AiAudience) : 'admin'}
          onSaved={() => void load()}
          onClose={close}
        />
      )}
    </>
  )
}
