import { Link } from 'react-router-dom'
import { CalendarDays } from 'lucide-react'
import { parseInline, type Inline } from '../lib/markdown'

/** 街道聊天的一則訊息：行內 Markdown（粗體、斜體、刪除線、程式碼、連結）、@夥伴、#活動 */
export default function StreetChatBody({ body }: { body: string }) {
  return <>{draw(parseInline(body))}</>
}

const draw = (nodes: Inline[]) =>
  nodes.map((t, i) => {
    switch (t.type) {
      case 'text':
        return t.text
      case 'br':
        return <br key={i} />
      case 'code':
        return <code key={i}>{t.text}</code>
      case 'strong':
        return <strong key={i}>{draw(t.children)}</strong>
      case 'em':
        return <em key={i}>{draw(t.children)}</em>
      case 'del':
        return <del key={i}>{draw(t.children)}</del>
      case 'tag':
        return `#${t.tag}`
      case 'mention':
        return (
          <span key={i} className="chat-at">
            @{t.label}
          </span>
        )
      case 'event':
        return (
          <Link key={i} to={t.path} className="chat-event" title={`前往「${t.name}」`} onMouseDown={(e) => e.preventDefault()}>
            <CalendarDays size={13} /> {t.name}
          </Link>
        )
      default:
        return (
          <a key={i} href={t.url} title={t.url} target="_blank" rel="noreferrer noopener" onMouseDown={(e) => e.preventDefault()}>
            {t.type === 'url' ? t.url.replace(/^https?:\/\//, '') : draw(t.children)}
          </a>
        )
    }
  })
