import { useEffect, useRef, useState, type DragEvent } from 'react'
import { ImagePlus, Loader2, X, Camera } from 'lucide-react'
import { uploadReceipt, uploadSmall, useSignedUrls } from '../lib/receipts'

/** 收據／照片：上傳（點擊、拖曳、貼上）、預覽、移除、點圖放大 */
export default function ReceiptsField({
  txnId,
  paths,
  onChange,
  onUploaded,
  readOnly,
  onError,
  bucket,
  label = '收據／照片',
  small,
  hint = '手機可直接拍照；電腦可點擊、拖曳或貼上（Ctrl+V）圖片。會自動壓縮。',
}: {
  txnId: string
  paths: string[]
  onChange: (paths: string[]) => void
  onUploaded: (path: string) => void
  readOnly: boolean
  onError: (msg: string) => void
  bucket?: string
  label?: string
  /** 壓得更小、不存縮圖，給匯款截圖這類只要看清楚文字的圖片 */
  small?: boolean
  hint?: string
}) {
  const input = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(0)
  const [over, setOver] = useState(false)
  const [view, setView] = useState<string | null>(null)
  const urls = useSignedUrls(paths, bucket)
  const thumbs = useSignedUrls(paths, bucket, true)
  const latest = useRef(paths)
  latest.current = paths

  const add = async (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith('image/'))
    if (!imgs.length) return
    setBusy((n) => n + imgs.length)
    for (const f of imgs) {
      try {
        const path = await (small ? uploadSmall : uploadReceipt)(txnId, f, bucket)
        onUploaded(path)
        latest.current = [...latest.current, path]
        onChange(latest.current)
      } catch (e) {
        onError(`上傳失敗：${(e as Error).message}`)
      } finally {
        setBusy((n) => n - 1)
      }
    }
  }

  // 在面板開著時可以直接 Ctrl+V 貼上截圖
  useEffect(() => {
    if (readOnly) return
    const onPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return // 已經被文章編輯器處理
      const files = [...(e.clipboardData?.files ?? [])]
      if (files.some((f) => f.type.startsWith('image/'))) {
        e.preventDefault()
        void add(files)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    if (!readOnly) void add([...e.dataTransfer.files])
  }

  return (
    <div className="receipts">
      <span className="prop-label">
        {label}
        {paths.length > 0 && `（${paths.length}）`}
      </span>
      <div
        className={`receipt-grid ${over ? 'over' : ''}`}
        onDragOver={(e) => {
          if (readOnly) return
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        {paths.map((p) => (
          <div key={p} className="receipt-thumb">
            {thumbs[p] ? (
              <button type="button" className="thumb-btn" onClick={() => setView(p)} aria-label="放大圖片">
                <img src={thumbs[p]} alt="收據" loading="lazy" />
              </button>
            ) : (
              <div className="skeleton" style={{ width: '100%', height: '100%' }} />
            )}
            {!readOnly && (
              <button
                type="button"
                className="thumb-remove"
                aria-label="移除圖片"
                onClick={() => onChange(paths.filter((x) => x !== p))}
              >
                <X size={12} />
              </button>
            )}
          </div>
        ))}
        {Array.from({ length: busy }, (_, i) => (
          <div key={`up-${i}`} className="receipt-thumb uploading">
            <Loader2 size={18} className="spin" />
          </div>
        ))}
        {!readOnly && (
          <button type="button" className="receipt-add camera-only" onClick={() => camera.current?.click()}>
            <Camera size={20} />
            <span>拍照</span>
          </button>
        )}
        {!readOnly && (
          <button type="button" className="receipt-add" onClick={() => input.current?.click()}>
            <ImagePlus size={20} />
            <span className="fine-only">新增</span>
            <span className="coarse-only">相簿</span>
          </button>
        )}
        {readOnly && paths.length === 0 && <span className="muted small-text">沒有附件</span>}
      </div>
      {!readOnly && hint && <small className="muted">{hint}</small>}
      {/* 手機上直接開後鏡頭拍照 */}
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          void add([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          void add([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />

      {view && urls[view] && (
        <div className="lightbox" onClick={() => setView(null)}>
          <img src={urls[view]} alt="收據" />
          <div className="lightbox-bar" onClick={(e) => e.stopPropagation()}>
            <a href={urls[view]} target="_blank" rel="noreferrer">
              開新分頁
            </a>
            <button type="button" className="ghost small" onClick={() => setView(null)}>
              關閉
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
