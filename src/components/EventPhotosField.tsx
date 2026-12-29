import { useRef, useState, type DragEvent } from 'react'
import { GripVertical, ImagePlus, Loader2, X } from 'lucide-react'
import { moveItem, useDragSort } from '../lib/dragSort'
import { EVENT_PHOTO_SIDE, MAX_EVENT_PHOTOS, useEventPhotoUrls } from '../lib/eventPhotos'
import { PHOTO_BUCKET, uploadReceipt } from '../lib/receipts'
import PhotoViewer from './PhotoViewer'

/** 編輯活動圖片：一次選多張、拖曳排序、移除 */
export default function EventPhotosField({
  folder,
  paths,
  onChange,
  onUploaded,
  onBusy,
}: {
  folder: string
  paths: string[]
  onChange: (paths: string[]) => void
  /** 記下這次上傳的檔案，沒存檔就清掉 */
  onUploaded: (path: string) => void
  onBusy: (busy: boolean) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [left, setLeft] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [over, setOver] = useState(false)
  const [view, setView] = useState<number | null>(null)
  const thumbs = useEventPhotoUrls(paths, true)
  const full = useEventPhotoUrls(view === null ? [] : paths)
  // 上傳途中可能同時排序或移除，要接在最新的清單後面
  const latest = useRef(paths)
  latest.current = paths
  const { listRef, handleProps, itemClass } = useDragSort(paths.length, (from, to) =>
    onChange(moveItem(paths, from, to)),
  )

  const add = async (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith('image/'))
    if (left || !images.length) return
    const room = MAX_EVENT_PHOTOS - paths.length
    const problems = images.length > room ? [`最多 ${MAX_EVENT_PHOTOS} 張，超過的沒有上傳`] : []
    const todo = images.slice(0, Math.max(0, room))
    setError(null)
    onBusy(true)
    for (const [n, file] of todo.entries()) {
      setLeft(todo.length - n)
      try {
        const path = await uploadReceipt(folder, file, PHOTO_BUCKET, EVENT_PHOTO_SIDE)
        onUploaded(path)
        latest.current = [...latest.current, path]
        onChange(latest.current)
      } catch (e) {
        problems.push(`「${file.name}」上傳失敗：${(e as Error).message}`)
      }
    }
    setLeft(0)
    onBusy(false)
    setError(problems.join('；') || null)
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    void add([...e.dataTransfer.files])
  }

  return (
    <div
      className={`event-photos-field ${over ? 'over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <span className="prop-label">活動圖片{paths.length > 0 && `（${paths.length}）`}</span>
      {paths.length > 0 && (
        <div className="event-photos-list" ref={listRef}>
          {paths.map((p, i) => (
            <div key={p} data-sort-item className={`event-photos-row ${itemClass(i)}`}>
              <button
                type="button"
                className="sort-handle"
                aria-label={`移動第 ${i + 1} 張，可用上下鍵`}
                {...handleProps(i)}
              >
                <GripVertical size={16} />
              </button>
              <button type="button" className="event-photos-thumb" aria-label={`放大第 ${i + 1} 張`} onClick={() => setView(i)}>
                {thumbs[p] ? <img src={thumbs[p]} alt="" /> : <span className="skeleton" />}
              </button>
              <span className="muted">第 {i + 1} 張</span>
              <button
                type="button"
                className="icon-btn"
                aria-label={`移除第 ${i + 1} 張`}
                onClick={() => onChange(paths.filter((x) => x !== p))}
              >
                <X size={16} />
              </button>
            </div>
          ))}
        </div>
      )}
      <button
        type="button"
        className="ghost small"
        disabled={left > 0 || paths.length >= MAX_EVENT_PHOTOS}
        onClick={() => input.current?.click()}
      >
        {left > 0 ? <Loader2 size={14} className="spin" /> : <ImagePlus size={14} />}
        {left > 0 ? `上傳中，剩 ${left} 張` : '新增圖片'}
      </button>
      <small className="muted">
        菜單、場地照片等，可以一次選多張。顯示在報名頁與官網活動頁，按「儲存」後生效。
      </small>
      {error && <p className="error">{error}</p>}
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
      {view !== null && paths.length > 0 && (
        <PhotoViewer items={paths.map((p) => full[p] ?? '')} start={view} onClose={() => setView(null)} />
      )}
    </div>
  )
}
