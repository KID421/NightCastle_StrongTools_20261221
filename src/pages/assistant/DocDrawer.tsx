import { useRef, useState } from 'react'
import { FileUp, Trash2 } from 'lucide-react'
import Drawer from '../../components/Drawer'
import { aiAudiences, type AiAudience, type AiDoc } from '../../lib/assistant'
import { supabase } from '../../lib/supabase'
import { useUI } from '../../lib/ui'

const MAX = 50000

/** 新增或編輯一份資料 */
export default function DocDrawer({
  doc,
  question,
  initialAudience,
  onSaved,
  onClose,
}: {
  doc: AiDoc | null
  /** 要補答案的問題 */
  question: string | null
  /** 新增時預設誰能問到；補答案時帶入提問者的身份，補完對方才問得到 */
  initialAudience: AiAudience
  onSaved: () => void
  onClose: () => void
}) {
  const { toast, confirm } = useUI()
  const [title, setTitle] = useState(doc?.title ?? (question ?? '').slice(0, 100))
  const [content, setContent] = useState(doc?.content ?? '')
  const [audience, setAudience] = useState<AiAudience>(doc?.audience ?? initialAudience)
  const [saving, setSaving] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const dirty = title !== (doc?.title ?? (question ?? '').slice(0, 100)) || content !== (doc?.content ?? '') || audience !== (doc?.audience ?? initialAudience)

  const close = async () => {
    if (dirty && !(await confirm({ title: '放棄還沒儲存的修改？', danger: true, okLabel: '放棄' }))) return
    onClose()
  }

  const importFile = async (file: File) => {
    if (file.size > 400_000) return toast('檔案太大，請拆成幾份再匯入', 'error')
    const text = (await file.text()).replace(/\r\n?/g, '\n').trim()
    if (text.includes('\u0000') || text.includes('\ufffd')) return toast('讀不懂這個檔案，請另存成 UTF-8 的文字檔', 'error')
    const next = content.trim() ? `${content.trim()}\n\n${text}` : text
    if (next.length > MAX) return toast(`匯入後會超過 ${MAX.toLocaleString('zh-TW')} 字，請拆成幾份`, 'error')
    setContent(next)
    if (!title.trim()) setTitle(file.name.replace(/\.[^.]+$/, '').slice(0, 100))
  }

  const save = async () => {
    setSaving(true)
    const row = { title: title.trim(), content: content.trim(), audience }
    const { error } = doc
      ? await supabase.from('ai_docs').update(row).eq('id', doc.id).select('id').single()
      : await supabase.from('ai_docs').insert(row)
    setSaving(false)
    if (error) return toast(error.message, 'error')
    toast(doc ? '已儲存' : '已新增，現在就能問到')
    onSaved()
    onClose()
  }

  const remove = async () => {
    if (!doc) return
    const ok = await confirm({ title: `刪除「${doc.title}」？`, body: 'AI 之後就不會用到這份資料。無法復原。', danger: true, okLabel: '刪除' })
    if (!ok) return
    const { error } = await supabase.from('ai_docs').delete().eq('id', doc.id)
    if (error) return toast(error.message, 'error')
    toast('已刪除')
    onSaved()
    onClose()
  }

  return (
    <Drawer
      title={doc ? '編輯資料' : '新增資料'}
      onClose={() => void close()}
      footer={
        <>
          {doc && (
            <button className="ghost danger" onClick={() => void remove()}>
              <Trash2 size={15} /> 刪除
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button disabled={!title.trim() || !content.trim() || saving} onClick={() => void save()}>
            {saving ? '儲存中…' : '儲存'}
          </button>
        </>
      }
    >
      <div className="ai-doc-form">
        <label className="prop-label" htmlFor="ai-title">
          標題
        </label>
        <input id="ai-title" autoFocus maxLength={100} placeholder="例：Game Jam 常見問題" value={title} onChange={(e) => setTitle(e.target.value)} />
        <span className="prop-label">誰能問到</span>
        <div className="seg wide" role="group" aria-label="誰能問到">
          {(Object.keys(aiAudiences) as AiAudience[]).map((k) => (
            <button key={k} type="button" className={audience === k ? 'on' : ''} aria-pressed={audience === k} onClick={() => setAudience(k)}>
              {aiAudiences[k]}
            </button>
          ))}
        </div>
        <div className="row-left">
          <label className="prop-label" htmlFor="ai-content" style={{ flex: 1 }}>
            內容
          </label>
          <button type="button" className="ghost small" onClick={() => picker.current?.click()}>
            <FileUp size={14} /> 匯入文字檔
          </button>
          <input
            ref={picker}
            type="file"
            accept=".txt,.md,.csv,text/plain,text/markdown,text/csv"
            aria-label="文字檔"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void importFile(file)
            }}
          />
        </div>
        <textarea
          id="ai-content"
          rows={16}
          maxLength={MAX}
          placeholder={'直接貼上文字，或寫成一問一答：\n\n問：可以帶朋友一起來嗎？\n答：可以，每個人都要自己報名。'}
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />
        <p className="muted small-text">
          {content.length.toLocaleString('zh-TW')} / {MAX.toLocaleString('zh-TW')} 字。一份資料講一個主題，AI 比較容易找對。
        </p>
      </div>
    </Drawer>
  )
}
