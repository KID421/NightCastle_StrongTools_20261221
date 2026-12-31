import { useEffect, type RefObject } from 'react'

/**
 * 手機鍵盤打開時會蓋住畫面下半部，把剩下的空間寫進面板的 CSS 變數：
 * --room＝看得到的高度、--keyboard＝被鍵盤蓋住的高度；鍵盤開著時加上 typing。
 */
export function useKeyboardRoom(panel: RefObject<HTMLElement | null>, open: boolean) {
  useEffect(() => {
    const vv = window.visualViewport
    if (!open || !vv) return
    const fit = () => {
      const covered = window.innerHeight - vv.height - vv.offsetTop
      panel.current?.style.setProperty('--room', `${Math.round(vv.height)}px`)
      panel.current?.style.setProperty('--keyboard', `${Math.round(Math.max(0, covered))}px`)
      panel.current?.classList.toggle('typing', covered > 120)
    }
    fit()
    vv.addEventListener('resize', fit)
    vv.addEventListener('scroll', fit)
    return () => {
      vv.removeEventListener('resize', fit)
      vv.removeEventListener('scroll', fit)
    }
  }, [panel, open])
}
