import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Megaphone, Pin } from 'lucide-react'
import { supabase, type ProjectPost } from '../../lib/supabase'
import { useRealtime } from '../../lib/realtime'
import { useMembers } from '../../lib/members'
import { excerpt } from '../../lib/richtext'
import { shortDate } from '../../lib/date'
import Avatar from '../Avatar'

/** 總覽頁上方的最新消息（置頂優先，最多 3 則） */
export default function NewsStrip() {
  const members = useMembers()
  const [news, setNews] = useState<ProjectPost[] | null>(null)

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('project_posts')
      .select('id, title, body, pinned, tags, happened_on, author_id, created_at')
      .is('project_id', null)
      .order('pinned', { ascending: false })
      .order('happened_on', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(3)
    setNews((data as ProjectPost[]) ?? [])
  }, [])

  useEffect(() => {
    void load()
  }, [load])
  useRealtime('project_posts', load)

  if (!news?.length) return null

  return (
    <div className="panel news-strip">
      <div className="panel-head">
        <h3>
          <Megaphone size={16} /> 最新消息
        </h3>
        <Link to="/news" className="link small-text">
          全部消息 <ArrowRight size={13} />
        </Link>
      </div>
      <ul>
        {news.map((n) => {
          const author = members.find((m) => m.id === n.author_id)
          return (
            <li key={n.id}>
              <Link to={`/news?post=${n.id}`}>
                <span className="news-title">
                  {n.pinned && <Pin size={13} className="pin-icon" aria-label="置頂" />}
                  {n.title}
                </span>
                <span className="news-excerpt muted">{excerpt(n.body, 60)}</span>
                <span className="news-meta muted small-text">
                  <Avatar profile={author} size={16} /> {author?.display_name ?? ''} · {shortDate(n.happened_on)}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
