import { Link } from 'react-router-dom'
import { CalendarDays } from 'lucide-react'
import { chatTokens } from '../lib/streetChatTags'

/** 一則街道聊天的內文。連結由 Street.tsx 統一開新分頁 */
export default function StreetChatBody({ body }: { body: string }) {
  return (
    <span>
      {chatTokens(body).map((t, i) =>
        t.type === 'text' ? (
          t.text
        ) : t.type === 'member' ? (
          <span key={i} className="chat-at">
            @{t.name}
          </span>
        ) : (
          <Link key={i} to={t.path} className="chat-event" title={`在新分頁打開「${t.name}」`} onMouseDown={(e) => e.preventDefault()}>
            <CalendarDays size={13} /> {t.name}
          </Link>
        ),
      )}
    </span>
  )
}
