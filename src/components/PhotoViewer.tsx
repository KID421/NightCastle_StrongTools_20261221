import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Images, X, ZoomIn, ZoomOut } from 'lucide-react'

/** 看大圖：左右切換（按鈕、方向鍵、滑動），點圖片放大到能看清楚小字，再點一次縮回 */
export default function PhotoViewer({
  items,
  start,
  onClose,
}: {
  /** 圖片網址；還沒取得的給空字串 */
  items: string[]
  start: number
  onClose: () => void
}) {
  const [i, setI] = useState(start)
  const [zoom, setZoom] = useState(false)
  const go = useCallback(
    (d: number) => {
      setZoom(false)
      setI((x) => (x + d + items.length) % items.length)
    },
    [items.length],
  )
  const touchX = useRef<number | null>(null)
  const stage = useRef<HTMLDivElement>(null)
  /** 點的位置（占圖片的比例），放大後捲到那裡 */
  const focus = useRef({ x: 0.5, y: 0 })

  useEffect(() => {
    // 在編輯面板裡打開時，Esc 只關大圖，不關面板
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [go, onClose])

  useEffect(() => {
    const el = stage.current
    if (!zoom || !el) return
    el.scrollLeft = focus.current.x * el.scrollWidth - el.clientWidth / 2
    el.scrollTop = focus.current.y * el.scrollHeight - el.clientHeight / 2
  }, [zoom])

  const toggle = (e: MouseEvent<HTMLImageElement>) => {
    e.stopPropagation()
    const r = e.currentTarget.getBoundingClientRect()
    focus.current = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
    setZoom((z) => !z)
  }

  const url = items[i]
  return createPortal(
    <div
      className={`lightbox gallery ${zoom ? 'zoomed' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="看大圖"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation()
        onClose()
      }}
      onTouchStart={(e) => (touchX.current = e.touches.length === 1 ? e.touches[0].clientX : null)}
      onTouchEnd={(e) => {
        const from = touchX.current
        touchX.current = null
        // 放大時手指是用來移動圖片；用兩指縮放時也不換張
        if (from === null || zoom || (window.visualViewport?.scale ?? 1) > 1.05) return
        const dx = e.changedTouches[0].clientX - from
        if (Math.abs(dx) > 40 && items.length > 1) go(dx < 0 ? 1 : -1)
      }}
    >
      <div className="gallery-stage" ref={stage}>
        {url ? <img src={url} alt={`第 ${i + 1} 張`} onClick={toggle} /> : <div className="skeleton" />}
      </div>
      {items.length > 1 && (
        <>
          <button
            type="button"
            className="gallery-nav prev"
            aria-label="上一張"
            onClick={(e) => {
              e.stopPropagation()
              go(-1)
            }}
          >
            <ChevronLeft size={22} />
          </button>
          <button
            type="button"
            className="gallery-nav next"
            aria-label="下一張"
            onClick={(e) => {
              e.stopPropagation()
              go(1)
            }}
          >
            <ChevronRight size={22} />
          </button>
        </>
      )}
      <div className="lightbox-bar" onClick={(e) => e.stopPropagation()}>
        {items.length > 1 && (
          <span className="muted">
            <Images size={14} /> {i + 1} / {items.length}
          </span>
        )}
        {url && (
          <button
            type="button"
            className="ghost small"
            onClick={() => {
              focus.current = { x: 0.5, y: 0 }
              setZoom((z) => !z)
            }}
          >
            {zoom ? <ZoomOut size={14} /> : <ZoomIn size={14} />} {zoom ? '縮小' : '放大'}
          </button>
        )}
        {url && (
          <a href={url} target="_blank" rel="noreferrer">
            開新分頁
          </a>
        )}
        <button type="button" className="ghost small" onClick={onClose}>
          <X size={14} /> 關閉
        </button>
      </div>
    </div>,
    document.body,
  )
}
