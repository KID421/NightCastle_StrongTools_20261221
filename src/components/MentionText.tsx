import { Fragment, useMemo } from 'react'
import type { Profile } from '../lib/supabase'
import { openSearch, tokenize } from '../lib/mentions'

/** 顯示含有 @標記、#標籤、網址的純文字說明 */
export default function MentionText({
  text,
  members,
  className,
  onTagClick = (t) => openSearch(`#${t}`),
}: {
  text: string | null | undefined
  members?: Profile[]
  className?: string
  onTagClick?: (tag: string) => void
}) {
  const tokens = useMemo(() => tokenize(text ?? ''), [text])
  if (!text) return null
  return (
    <div className={`mention-text ${className ?? ''}`}>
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
        return (
          <button key={i} type="button" className="hashtag" onClick={() => onTagClick(t.tag)}>
            #{t.tag}
          </button>
        )
      })}
    </div>
  )
}
