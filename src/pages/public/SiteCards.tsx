import { Link } from 'react-router-dom'
import { ArrowRight, CalendarDays, MapPin, MessageCircle } from 'lucide-react'
import { colorHex } from '../../lib/colors'
import { projectDates } from '../../lib/projects'
import type { announcements } from '../../lib/changelog'
import { excerpt } from '../../lib/richtext'
import { useAuth } from '../../auth/AuthProvider'
import MemberLink from '../../components/MemberLink'
import MentionText from '../../components/MentionText'
import { plainText } from '../../lib/markdown'

/* ---------- 資料型別（對應 0019 的公開函式） ---------- */
export interface SiteEvent {
  id: string
  name: string
  starts_on: string | null
  ends_on: string | null
  location: string | null
  location_url?: string | null
  summary: string | null
  color: string
  cover: string | null
  reg_slug?: string | null
  posts?: number
}
export interface SitePost {
  id: string
  title: string
  cover: string | null
  happened_on: string
  tags: string[]
  pinned?: boolean
  project_id: string | null
  project_name: string | null
  body: string
}
export interface SiteSurvey {
  id: string
  title: string
  description: string | null
  cover: string | null
  audience: 'public' | 'community'
  anonymous: boolean
  closes_at: string | null
  questions: number
}
export interface SitePoll {
  id: string
  title: string
  description: string | null
  open: boolean
  multi: boolean
  max_choices: number | null
  anonymous: boolean
  show_results: 'always' | 'voted' | 'closed'
  closes_at: string | null
  total: number
  /** count 為 null＝結果還沒公布 */
  options: { label: string; count: number | null }[]
}
export interface SiteData {
  title: string
  tagline: string | null
  about: string | null
  links: Record<string, string>
  upcoming: SiteEvent[]
  past: SiteEvent[]
  posts: SitePost[]
  /** 0030 之後才有 */
  surveys?: SiteSurvey[]
  polls?: SitePoll[]
}

/** Discord 同步的活動與人數（0035） */
export interface SiteDiscord {
  members: number | null
  events: {
    id: string
    name: string
    description: string | null
    starts_at: string
    ends_at: string | null
    active: boolean
    kind: 'stage' | 'voice' | 'external'
    location: string | null
    cover: string | null
    url: string
    interested: number
    recurring: boolean
  }[]
}

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

export const year = (e: { starts_on: string | null }) => (e.starts_on ? e.starts_on.slice(0, 4) : '')

export function DiscordEventCard({ e }: { e: SiteDiscord['events'][number] }) {
  return (
    <a href={e.url} target="_blank" rel="noreferrer noopener" className="site-card">
      <div className="site-cover discord">
        {e.cover ? <img src={e.cover} alt="" loading="lazy" /> : <MessageCircle size={44} />}
      </div>
      <div className="site-card-body">
        <small className="muted">
          {e.active && <span className="tag pos">進行中</span>}
          <CalendarDays size={13} /> {fmtTime(e.starts_at)}
          {e.recurring && ' · 定期舉辦'}
          {e.location && (
            <>
              {' '}
              · <MapPin size={13} /> {e.location}
            </>
          )}
        </small>
        <strong>{e.name}</strong>
        {e.description && <p className="site-clamp">{plainText(e.description)}</p>}
        <span className="site-card-cta">
          到 Discord 查看{e.interested > 0 && `（${e.interested} 人有興趣）`} <ArrowRight size={14} />
        </span>
      </div>
    </a>
  )
}

export function Cover({ path, url, color, alt = '' }: { path: string | null; url?: string; color: string; alt?: string }) {
  return (
    <div className="site-cover" style={{ ['--pc' as string]: colorHex(color) }}>
      {path && url ? <img src={url} alt={alt} loading="lazy" /> : <span className="site-cover-mark">夜</span>}
    </div>
  )
}

export function EventCard({ e, url, past }: { e: SiteEvent; url?: string; past?: boolean }) {
  return (
    <Link to={`/site/event/${e.id}`} className="site-card">
      <Cover path={e.cover} url={url} color={e.color} alt={e.name} />
      <div className="site-card-body">
        <small className="muted">
          <CalendarDays size={13} /> {projectDates(e)} {year(e)}
          {e.location && (
            <>
              {' '}
              · <MapPin size={13} /> {e.location}
            </>
          )}
        </small>
        <strong>{e.name}</strong>
        {e.summary && <p>{plainText(e.summary)}</p>}
        <span className="site-card-cta">
          {past ? (e.posts ? `${e.posts} 篇回顧` : '看活動') : e.reg_slug ? '報名中' : '了解更多'}{' '}
          <ArrowRight size={14} />
        </span>
      </div>
    </Link>
  )
}

export function PostCard({ p, url }: { p: SitePost; url?: string }) {
  return (
    <Link to={`/site/post/${p.id}`} className="site-post">
      {p.cover && url && <img src={url} alt="" loading="lazy" />}
      <div>
        <small className="muted">
          {p.happened_on.replaceAll('-', '/')}
          {p.project_name ? ` · ${p.project_name}` : ''}
        </small>
        <strong>{p.title}</strong>
        <p className="muted">{excerpt(p.body, 80)}</p>
        {p.tags.length > 0 && (
          <div className="post-tags">
            {p.tags.slice(0, 3).map((t) => (
              <span key={t} className="post-tag">
                #{t}
              </span>
            ))}
          </div>
        )}
      </div>
    </Link>
  )
}

export function PollCard({ p }: { p: SitePoll }) {
  const { session } = useAuth()
  const shown = p.options.some((o) => o.count !== null)
  const max = Math.max(1, ...p.options.map((o) => o.count ?? 0))
  return (
    <article className="site-card static">
      <div className="site-card-body">
        <small className="muted">
          <span className={`tag ${p.open ? 'pos' : 'muted'}`}>{p.open ? '投票中' : '已截止'}</span>
          {p.multi ? (p.max_choices ? `可選 ${p.max_choices} 項` : '可複選') : '單選'} · {p.total} 人投票
          {p.open && p.closes_at && ` · ${fmtTime(p.closes_at)} 截止`}
        </small>
        <strong>{p.title}</strong>
        {p.description && <MentionText className="site-clamp" text={p.description} onTagClick={null} />}
        <ul className="site-poll">
          {p.options.map((o, i) => (
            <li key={i} className={!p.open && o.count === max ? 'win' : ''}>
              {o.count !== null && <span className="site-poll-fill" style={{ width: `${(o.count / max) * 100}%` }} />}
              <MentionText inline text={o.label} onTagClick={null} />
              {o.count !== null && (
                <span className="site-poll-count">
                  {o.count} 票 <small>{p.total ? Math.round((o.count / p.total) * 100) : 0}%</small>
                </span>
              )}
            </li>
          ))}
        </ul>
        {p.open && !shown && (
          <small className="muted">{p.show_results === 'closed' ? '截止後公布結果' : '投票後就能看到結果'}</small>
        )}
        {p.open && (
          <MemberLink to={`/polls?open=${p.id}`} className="site-card-cta">
            {session ? '去投票' : '登入後投票'} <ArrowRight size={14} />
          </MemberLink>
        )}
      </div>
    </article>
  )
}

export function SurveyCard({ s, url }: { s: SiteSurvey; url?: string }) {
  const { session, guestLimited } = useAuth()
  return (
    <Link to={`/s/${s.id}`} className="site-card">
      {s.cover && url && (
        <div className="site-cover">
          <img src={url} alt="" loading="lazy" />
        </div>
      )}
      <div className="site-card-body">
        <small className="muted">
          {s.questions} 題{s.anonymous && ' · 匿名'}
          {s.closes_at && ` · ${fmtTime(s.closes_at)} 截止`}
        </small>
        <strong>{s.title}</strong>
        {s.description && <p className="site-clamp">{plainText(s.description)}</p>}
        <span className="site-card-cta">
          {s.audience === 'community' && guestLimited ? (
            '目前沒有開放填寫'
          ) : (
            <>
              {s.audience === 'community' && !session ? '登入後填寫' : '填寫問卷'} <ArrowRight size={14} />
            </>
          )}
        </span>
      </div>
    </Link>
  )
}

export function UpdateList({ items }: { items: typeof announcements }) {
  return (
    <ol className="site-updates">
      {items.map((a) => (
        <li key={a.version}>
          <div>
            <span className="tag accent">v{a.version}</span>
            <time className="muted" dateTime={a.date}>
              {a.date.replaceAll('-', '/')}
            </time>
          </div>
          <strong>{a.title}</strong>
          <p>{a.text}</p>
        </li>
      ))}
    </ol>
  )
}
