import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'

/** 浮動面板：以按鈕位置計算 fixed 座標（不會被抽屜捲動區裁掉），點外面或按 Esc 關閉 */
export function usePopover(width: number, height: number) {
  const anchor = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [style, setStyle] = useState<CSSProperties>({})

  const place = useCallback(() => {
    const r = anchor.current?.getBoundingClientRect()
    if (!r) return
    const vw = window.innerWidth
    const vh = window.innerHeight
    const w = Math.min(width, vw - 16)
    const left = Math.max(8, Math.min(r.left, vw - w - 8))
    const below = vh - r.bottom - 8
    const above = r.top - 8
    const h = Math.min(height, Math.max(below, above))
    // 下方放得下就往下開，否則貼著按鈕上緣往上開
    const pos = below >= h || below >= above ? { top: r.bottom + 6 } : { bottom: vh - r.top + 6 }
    setStyle({ position: 'fixed', left, ...pos, width: w, maxHeight: h, zIndex: 80 })
  }, [width, height])

  useLayoutEffect(() => {
    if (open) place()
  }, [open, place])

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (panel.current?.contains(t) || anchor.current?.contains(t)) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
      }
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, place])

  return { anchor, panel, open, setOpen, style }
}
