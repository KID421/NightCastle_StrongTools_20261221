import { useRef, useState } from 'react'
import { ImagePlus, Trash2 } from 'lucide-react'
import { PHOTO_BUCKET, uploadReceipt, useSignedUrls } from '../lib/receipts'

/** 單張圖片（封面、器材照片、作品截圖）：上傳到 project-photos 的指定資料夾 */
export default function CoverPicker({
  value,
  folder,
  onChange,
  label = '上傳封面',
  aspect = '16 / 9',
}: {
  value: string | null
  folder: string
  onChange: (path: string | null) => void
  label?: string
  aspect?: string
}) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const urls = useSignedUrls(value ? [value] : [], PHOTO_BUCKET)
  const url = value ? urls[value] : null

  const pick = async (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) return setError('請選擇圖片檔')
    setBusy(true)
    setError(null)
    try {
      onChange(await uploadReceipt(folder, file, PHOTO_BUCKET))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <div className="cover-picker">
      {value ? (
        <div className="cover-picker-img" style={{ aspectRatio: aspect }}>
          {url ? <img src={url} alt="" /> : <div className="skeleton" />}
          <div className="cover-picker-actions">
            <button type="button" className="small" onClick={() => input.current?.click()} disabled={busy}>
              <ImagePlus size={14} /> 更換
            </button>
            <button type="button" className="small ghost danger" onClick={() => onChange(null)}>
              <Trash2 size={14} /> 移除
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="cover-picker-empty"
          style={{ aspectRatio: aspect }}
          onClick={() => input.current?.click()}
          disabled={busy}
        >
          <ImagePlus size={20} />
          {busy ? '上傳中…' : label}
        </button>
      )}
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => void pick(e.target.files?.[0])} />
      {error && <p className="error">{error}</p>}
    </div>
  )
}
