import { useRef, useState, type FormEvent } from 'react'
import { ImagePlus, RotateCcw, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { imageToIcon, normalizeUrl, type ResourceLink } from '../lib/resources'
import { useUI } from '../lib/ui'
import EmojiPicker from './EmojiPicker'
import ResourceIcon from './ResourceIcon'

/** 新增或編輯資料區的一個項目 */
export default function ResourceDialog({
  item,
  nextSort,
  onSaved,
  onClose,
}: {
  item: ResourceLink | null
  nextSort: number
  onSaved: () => void
  onClose: () => void
}) {
  const { toast } = useUI()
  const [name, setName] = useState(item?.name ?? '')
  const [url, setUrl] = useState(item?.url ?? '')
  const [icon, setIcon] = useState<string | null>(item?.icon ?? null)
  const [saving, setSaving] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const link = normalizeUrl(url)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !link || saving) return
    setSaving(true)
    const row = { name: name.trim(), url: link, icon }
    const { error } = item
      ? await supabase.from('resource_links').update(row).eq('id', item.id).select('id').single()
      : await supabase.from('resource_links').insert({ ...row, sort: nextSort })
    setSaving(false)
    if (error) return toast(error.message, 'error')
    toast(item ? '已儲存' : `已新增「${row.name}」`)
    onSaved()
    onClose()
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form
        className="modal"
        role="dialog"
        aria-label={item ? '編輯資料' : '新增資料'}
        onSubmit={submit}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
      >
        <div className="row-left">
          <h3 style={{ flex: 1, margin: 0 }}>{item ? '編輯資料' : '新增資料'}</h3>
          <button type="button" className="icon-btn" aria-label="關閉" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="row-left wrap">
          <ResourceIcon icon={icon} url={url} />
          <EmojiPicker onPick={setIcon} label="選表情符號當圖示" size={18} />
          <button type="button" className="ghost small" onClick={() => picker.current?.click()}>
            <ImagePlus size={14} /> 上傳圖片
          </button>
          {icon && (
            <button type="button" className="ghost small" onClick={() => setIcon(null)}>
              <RotateCcw size={14} /> 預設圖示
            </button>
          )}
          <input
            ref={picker}
            type="file"
            accept="image/*"
            aria-label="圖示圖片"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) imageToIcon(file).then(setIcon, (err: Error) => toast(err.message, 'error'))
            }}
          />
        </div>
        <label className="prop-label" htmlFor="res-name">
          名稱
        </label>
        <input
          id="res-name"
          autoFocus
          maxLength={40}
          placeholder="例：活動照片"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <label className="prop-label" htmlFor="res-url">
          連結
        </label>
        <input
          id="res-url"
          inputMode="url"
          autoComplete="off"
          maxLength={900}
          placeholder="https://…"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
        {url.trim() && !link && <p className="error small-text">這不是完整的網址，請貼上 https:// 開頭的連結</p>}
        <div className="modal-actions">
          <span style={{ flex: 1 }} />
          <button type="button" className="ghost" onClick={onClose}>
            取消
          </button>
          <button disabled={!name.trim() || !link || saving}>{saving ? '儲存中…' : '儲存'}</button>
        </div>
      </form>
    </div>
  )
}
