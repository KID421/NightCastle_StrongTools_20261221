import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'

/** 把陣列中第 from 個移到插入點 to（0～length，以移動前的位置計算） */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const next = [...list]
  const [it] = next.splice(from, 1)
  next.splice(to > from ? to - 1 : to, 0, it)
  return next
}

/**
 * 拖曳排序：滑鼠與手指都能用。
 * - 清單容器加上 ref={listRef}，每個項目加上 data-sort-item（要是容器的直接子元素）
 * - 把手加上 {...handleProps(i)}；也可以用鍵盤 ↑ ↓ 移動
 * - drag 是目前拖曳狀態：from＝拖的是第幾個、to＝會插到第幾個前面
 */
export function useDragSort<E extends HTMLElement = HTMLDivElement>(count: number, onMove: (from: number, to: number) => void) {
  const listRef = useRef<E>(null)
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null)
  const state = useRef<{ from: number; to: number; y: number } | null>(null)
  const frame = useRef(0)

  const stop = () => {
    cancelAnimationFrame(frame.current)
    state.current = null
    setDrag(null)
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const dragging = drag !== null
  useEffect(() => {
    if (!dragging) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      stop()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [dragging])

  const update = () => {
    const s = state.current
    if (!s || !listRef.current) return
    const items = [...listRef.current.querySelectorAll<HTMLElement>(':scope > [data-sort-item]')]
    const at = items.findIndex((el) => {
      const r = el.getBoundingClientRect()
      return s.y < r.top + r.height / 2
    })
    const to = at < 0 ? items.length : at
    if (to === s.to) return
    s.to = to
    setDrag({ from: s.from, to })
  }

  // 拖到畫面上下邊緣時自動捲動
  const tick = () => {
    const s = state.current
    if (!s) return
    const edge = 90
    const vh = window.innerHeight
    const speed = s.y < edge ? s.y - edge : s.y > vh - edge ? s.y - (vh - edge) : 0
    if (speed) {
      scrollParent(listRef.current).scrollBy(0, speed / 5)
      update()
    }
    frame.current = requestAnimationFrame(tick)
  }

  const handleProps = (i: number) => ({
    // 不搶焦點、不觸發卡片的點擊：卡片展開會讓版面在拖曳中跳動
    onMouseDown: (e: MouseEvent<HTMLElement>) => e.preventDefault(),
    onClick: (e: MouseEvent<HTMLElement>) => e.stopPropagation(),
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return
      e.currentTarget.setPointerCapture(e.pointerId)
      state.current = { from: i, to: i, y: e.clientY }
      setDrag({ from: i, to: i })
      frame.current = requestAnimationFrame(tick)
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (!state.current) return
      state.current.y = e.clientY
      update()
    },
    onPointerUp: () => {
      const s = state.current
      stop()
      if (s && s.to !== s.from && s.to !== s.from + 1) onMove(s.from, s.to)
    },
    onPointerCancel: stop,
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.key === 'ArrowUp' && i > 0) onMove(i, i - 1)
      else if (e.key === 'ArrowDown' && i < count - 1) onMove(i, i + 2)
      else return
      e.preventDefault()
    },
  })

  /** 項目的 class：正在拖的變淡，插入點顯示一條線 */
  const itemClass = (i: number) => {
    if (!drag) return ''
    if (i === drag.from) return 'sort-dragging'
    const moves = drag.to !== drag.from && drag.to !== drag.from + 1
    if (!moves) return ''
    if (i === drag.to) return 'sort-before'
    return drag.to === count && i === count - 1 ? 'sort-after' : ''
  }

  return { listRef, handleProps, itemClass }
}

function scrollParent(el: HTMLElement | null): Element {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p
  }
  return document.scrollingElement ?? document.documentElement
}
