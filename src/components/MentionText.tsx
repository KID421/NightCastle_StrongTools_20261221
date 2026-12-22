import { Fragment, useMemo } from 'react'
import type { Profile } from '../lib/supabase'
import { openSearch, tokenize } from '../lib/mentions'

/** 顯示含有 @標記、#標籤、網址的純文字說明 */
export default function MentionText({
  text,
  members,
  className,
  inline,
  onTagClick = (t) => openSearch(`#${t}`),
}: {
  text: string | null | undefined
  members?: Profile[]
  className?: string
  /** 放在標題、選項等行內位置 */
  inline?: boolean
  /** 給 null 時標籤不能點（公開頁、按鈕裡面） */
  onTagClick?: ((tag: string) => void) | null
}) {
  const tokens = useMemo(() => tokenize(text ?? ''), [text])
  if (!text) return null
  const Tag = inline ? 'span' : 'div'
  return (
    <Tag className={`mention-text ${className ?? ''}`}>
      {tokens.map((t, i) => {
        if (t.type === 'text') return <Fragment key={i}>{t.text}</Fragment>
        if (t.type === 'br') return <br key={i} />
        if (t.type === 'link')
          return (
            <a key={i} href={t.url} target="_blank" rel="noreferrer noopener">
              {t.url.replace(/^https?:\/\//, '')}
            </a>
          )
        if (t.type === 'mention') {
          const name = members?.find((m) => m.id === t.id)?.display_name ?? t.label
          return (
            <span key={i} className="mention" title={name}>
              @{name}
            </span>
          )
        }
        if (!onTagClick)
          return (
            <span key={i} className="hashtag">
              #{t.tag}
            </span>
          )
        return (
          <button key={i} type="button" className="hashtag" onClick={() => onTagClick(t.tag)}>
            #{t.tag}
          </button>
        )
      })}
    </Tag>
  )
}
