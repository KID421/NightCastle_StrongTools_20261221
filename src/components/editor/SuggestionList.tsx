import { forwardRef, useEffect, useImperativeHandle, useState } from 'react'
import type { SuggestionKeyDownProps } from '@tiptap/suggestion'

export interface SuggestionItem {
  id: string
  label: string
  /** 選單上顯示的文字（預設用 label） */
  title?: string
  hint?: string
  avatar?: string | null
}

export interface SuggestionListRef {
  onKeyDown: (p: SuggestionKeyDownProps) => boolean
}

/** @ 標記與 # 標籤共用的下拉選單 */
const SuggestionList = forwardRef<
  SuggestionListRef,
  { items: SuggestionItem[]; command: (item: { id: string; label: string }) => void; char: string }
>(function SuggestionList({ items, command, char }, ref) {
  const [index, setIndex] = useState(0)

  useEffect(() => setIndex(0), [items])

  const pick = (i: number) => {
    const it = items[i]
    if (it) command({ id: it.id, label: it.label })
  }

  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }) => {
      if (!items.length) return false
      if (event.key === 'ArrowDown') {
        setIndex((i) => (i + 1) % items.length)
        return true
      }
      if (event.key === 'ArrowUp') {
        setIndex((i) => (i - 1 + items.length) % items.length)
        return true
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        pick(index)
        return true
      }
      return false
    },
  }))

  return (
    <div className="suggest-list" role="listbox">
      {items.map((it, i) => (
        <button
          key={it.id}
          type="button"
          role="option"
          aria-selected={i === index}
          className={`suggest-item ${i === index ? 'on' : ''}`}
          onMouseDown={(e) => e.preventDefault()}
          onMouseEnter={() => setIndex(i)}
          onClick={() => pick(i)}
        >
          {char === '@' ? (
            it.avatar ? (
              <img className="avatar" src={it.avatar} alt="" style={{ width: 22, height: 22 }} />
            ) : (
              <span className="avatar" style={{ width: 22, height: 22, fontSize: 10 }}>
                {it.label.slice(0, 1)}
              </span>
            )
          ) : (
            <span className="suggest-hash">#</span>
          )}
          <span className="ellipsis">{it.title ?? it.label}</span>
          {it.hint && <small className="muted">{it.hint}</small>}
        </button>
      ))}
    </div>
  )
})

export default SuggestionList
