import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Camera,
  Gamepad2,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  Play,
  Ticket,
  Trophy,
  Video,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { colorHex } from '../../lib/colors'
import { projectDates } from '../../lib/projects'
import { excerpt } from '../../lib/richtext'
import { PHOTO_BUCKET, useSignedUrls } from '../../lib/receipts'
import { useAuth } from '../../auth/AuthProvider'
import RichContent from '../../components/RichContent'

/* ---------- 資料型別（對應 0019 的公開函式） ---------- */
interface SiteEvent {
  id: string
  name: string
  starts_on: string | null
  ends_on: string | null
  location: string | null
  summary: string | null
  color: string
  cover: string | null
  reg_slug?: string | null
  posts?: number
}
interface SitePost {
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
interface SiteData {
  title: string
  tagline: string | null
  about: string | null
  links: Record<string, string>
  upcoming: SiteEvent[]
  past: SiteEvent[]
  posts: SitePost[]
}

const linkInfo: { key: string; label: string; icon: typeof Globe }[] = [
  { key: 'discord', label: 'Discord', icon: MessageCircle },
  { key: 'instagram', label: 'Instagram', icon: Camera },
  { key: 'facebook', label: 'Facebook', icon: Globe },
  { key: 'youtube', label: 'YouTube', icon: Video },
  { key: 'website', label: '網站', icon: Globe },
  { key: 'email', label: 'Email', icon: Mail },
]

const year = (e: { starts_on: string | null }) => (e.starts_on ? e.starts_on.slice(0, 4) : '')

/** 官網共用外框：品牌、導覽、夥伴登入、頁尾 */
function SiteShell({
  title,
  links,
  children,
  color,
}: {
  title?: string
  links?: Record<string, string>
  children: ReactNode
  color?: string
}) {
  const { session } = useAuth()
  return (
    <div className="site" style={color ? { ['--pc' as string]: colorHex(color) } : undefined}>
      <header className="site-nav">
        <Link to="/site" className="site-brand">
          <img src="./icons/logo-64.png" alt="" />
          {title ?? '夜城'}
        </Link>
        <span style={{ flex: 1 }} />
        <Link to={session ? '/' : '/login'} className="site-login">
          {session ? '回到工作區' : '夥伴登入'}
        </Link>
      </header>
      <main className="site-main">{children}</main>
      <footer className="site-foot">
        <div className="site-links">
          {linkInfo
            .filter((l) => links?.[l.key])
            .map(({ key, label, icon: Icon }) => (
              <a
                key={key}
                href={key === 'email' ? `mailto:${links![key]}` : links![key]}
                target="_blank"
                rel="noreferrer noopener"
              >
                <Icon size={15} /> {label}
              </a>
            ))}
        </div>
        <small>
          © {new Date().getFullYear()} {title ?? '夜城'}
        </small>
      </footer>
    </div>
  )
}

function useSiteData() {
  const [data, setData] = useState<SiteData | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    supabase.rpc('public_site').then(({ data, error }) => {
      if (error || !data) return setError(true)
      setData(data as SiteData)
    })
  }, [])
  return { data, error }
}

function Cover({ path, url, color, alt = '' }: { path: string | null; url?: string; color: string; alt?: string }) {
  return (
    <div className="site-cover" style={{ ['--pc' as string]: colorHex(color) }}>
      {path && url ? <img src={url} alt={alt} loading="lazy" /> : <span className="site-cover-mark">夜</span>}
    </div>
  )
}

function EventCard({ e, url, past }: { e: SiteEvent; url?: string; past?: boolean }) {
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
        {e.summary && <p>{e.summary}</p>}
        <span className="site-card-cta">
          {past ? (e.posts ? `${e.posts} 篇回顧` : '看活動') : e.reg_slug ? '報名中' : '了解更多'}{' '}
          <ArrowRight size={14} />
        </span>
      </div>
    </Link>
  )
}

function PostCard({ p, url }: { p: SitePost; url?: string }) {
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

/* ---------- 首頁 ---------- */
export default function SiteHome() {
  const { data, error } = useSiteData()
  const covers = useMemo(
    () =>
      [...(data?.upcoming ?? []), ...(data?.past ?? []), ...(data?.posts ?? [])]
        .map((x) => x.cover)
        .filter((c): c is string => Boolean(c)),
    [data],
  )
  const urls = useSignedUrls(covers, PHOTO_BUCKET)

  useEffect(() => {
    if (data) document.title = data.tagline ? `${data.title}｜${data.tagline}` : data.title
  }, [data])

  if (error) {
    return (
      <SiteShell>
        <div className="center-card">
          <h1>官網還沒準備好</h1>
          <p className="muted">請管理員執行 0019_public_site.sql。</p>
        </div>
      </SiteShell>
    )
  }
  if (!data) return <SiteShell>{null}</SiteShell>

  return (
    <SiteShell title={data.title} links={data.links}>
      <section className="site-hero">
        <img className="site-hero-logo" src="./icons/icon-512.png" alt="" />
        <h1>{data.title}</h1>
        {data.tagline && <p className="site-tagline">{data.tagline}</p>}
        <div className="row-center wrap">
          {data.links.discord && (
            <a className="site-btn" href={data.links.discord} target="_blank" rel="noreferrer noopener">
              <MessageCircle size={16} /> 加入 Discord
            </a>
          )}
          {data.upcoming.length > 0 && (
            <a
              className="site-btn ghost"
              href="#upcoming"
              onClick={(e) => (
                e.preventDefault(),
                document.getElementById('upcoming')?.scrollIntoView({ behavior: 'smooth' })
              )}
            >
              近期活動
            </a>
          )}
        </div>
      </section>

      {data.about && (
        <section className="site-section site-about">
          <h2>關於我們</h2>
          <p>{data.about}</p>
        </section>
      )}

      <section className="site-section" id="upcoming">
        <h2>近期活動</h2>
        {data.upcoming.length === 0 ? (
          <p className="muted">目前沒有公開的活動，歡迎加入 Discord 追蹤最新消息。</p>
        ) : (
          <div className="site-grid">
            {data.upcoming.map((e) => (
              <EventCard key={e.id} e={e} url={e.cover ? urls[e.cover] : undefined} />
            ))}
          </div>
        )}
      </section>

      {data.posts.length > 0 && (
        <section className="site-section">
          <h2>最新文章</h2>
          <div className="site-posts">
            {data.posts.map((p) => (
              <PostCard key={p.id} p={p} url={p.cover ? urls[p.cover] : undefined} />
            ))}
          </div>
        </section>
      )}

      {data.past.length > 0 && (
        <section className="site-section">
          <h2>活動回顧</h2>
          <div className="site-grid">
            {data.past.map((e) => (
              <EventCard key={e.id} e={e} url={e.cover ? urls[e.cover] : undefined} past />
            ))}
          </div>
        </section>
      )}
    </SiteShell>
  )
}

/* ---------- 單一活動 ---------- */
interface ProjectData extends Omit<SiteEvent, 'posts'> {
  jam_theme: string | null
  posts: SitePost[]
  games:
    | {
        team: string
        title: string | null
        description: string | null
        play_url: string | null
        video_url: string | null
        cover: string | null
        rank: number
      }[]
    | null
}

export function SiteEventPage() {
  const { id = '' } = useParams()
  const site = useSiteData()
  const [p, setP] = useState<ProjectData | null>(null)
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    supabase.rpc('public_project', { p_id: id }).then(({ data, error }) => {
      if (error || !data) return setMissing(true)
      setP(data as ProjectData)
      document.title = `${(data as ProjectData).name}｜夜城`
    })
  }, [id])
  const covers = useMemo(
    () =>
      [p?.cover, ...(p?.posts ?? []).map((x) => x.cover), ...(p?.games ?? []).map((g) => g.cover)].filter(
        (c): c is string => Boolean(c),
      ),
    [p],
  )
  const urls = useSignedUrls(covers, PHOTO_BUCKET)

  if (missing) return <NotFound links={site.data?.links} title={site.data?.title} />
  if (!p) return <SiteShell title={site.data?.title}>{null}</SiteShell>

  return (
    <SiteShell title={site.data?.title} links={site.data?.links} color={p.color}>
      <Link to="/site" className="site-back">
        <ArrowLeft size={15} /> 回首頁
      </Link>
      <article className="site-article">
        {p.cover && urls[p.cover] && <img className="site-article-cover" src={urls[p.cover]} alt="" />}
        <h1>{p.name}</h1>
        <div className="project-meta">
          <span>
            <CalendarDays size={15} /> {projectDates(p)} {year(p)}
          </span>
          {p.location && (
            <span>
              <MapPin size={15} /> {p.location}
            </span>
          )}
        </div>
        {p.summary && <p className="site-lead">{p.summary}</p>}
        {p.reg_slug && (
          <Link className="site-btn" to={`/e/${p.reg_slug}`}>
            <Ticket size={16} /> 立即報名
          </Link>
        )}
        {p.jam_theme && (
          <div className="site-jam-theme">
            <Gamepad2 size={16} /> 本屆主題：<strong>{p.jam_theme}</strong>
          </div>
        )}
      </article>

      {p.games && p.games.length > 0 && (
        <section className="site-section">
          <h2>
            <Trophy size={18} /> 參賽作品
          </h2>
          <div className="site-grid">
            {p.games.map((g) => (
              <div key={g.team} className="site-card static">
                <Cover path={g.cover} url={g.cover ? urls[g.cover] : undefined} color={p.color} />
                <div className="site-card-body">
                  <small className="muted">
                    {g.rank <= 3 ? ['🥇', '🥈', '🥉'][g.rank - 1] + ' ' : ''}
                    {g.team}
                  </small>
                  <strong>{g.title || g.team}</strong>
                  {g.description && <p>{g.description}</p>}
                  <div className="row-left wrap">
                    {g.play_url && (
                      <a className="site-btn small" href={g.play_url} target="_blank" rel="noreferrer noopener">
                        <Play size={13} /> 試玩
                      </a>
                    )}
                    {g.video_url && (
                      <a className="site-btn small ghost" href={g.video_url} target="_blank" rel="noreferrer noopener">
                        <Video size={13} /> 影片
                      </a>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {p.posts.length > 0 && (
        <section className="site-section">
          <h2>活動回顧</h2>
          <div className="site-posts">
            {p.posts.map((x) => (
              <PostCard
                key={x.id}
                p={{ ...x, project_id: p.id, project_name: null }}
                url={x.cover ? urls[x.cover] : undefined}
              />
            ))}
          </div>
        </section>
      )}
    </SiteShell>
  )
}

/* ---------- 單篇文章 ---------- */
interface PostData extends SitePost {
  author: string | null
  photos: string[]
}

export function SitePostPage() {
  const { id = '' } = useParams()
  const site = useSiteData()
  const [p, setP] = useState<PostData | null>(null)
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    supabase.rpc('public_post', { p_id: id }).then(({ data, error }) => {
      if (error || !data) return setMissing(true)
      setP(data as PostData)
      document.title = `${(data as PostData).title}｜夜城`
    })
  }, [id])
  const urls = useSignedUrls([...(p?.cover ? [p.cover] : []), ...(p?.photos ?? [])], PHOTO_BUCKET)

  if (missing) return <NotFound links={site.data?.links} title={site.data?.title} />
  if (!p) return <SiteShell title={site.data?.title}>{null}</SiteShell>

  return (
    <SiteShell title={site.data?.title} links={site.data?.links}>
      <Link to={p.project_id && p.project_name ? `/site/event/${p.project_id}` : '/site'} className="site-back">
        <ArrowLeft size={15} /> {p.project_name ?? '回首頁'}
      </Link>
      <article className="site-article">
        {p.cover && urls[p.cover] && <img className="site-article-cover" src={urls[p.cover]} alt="" />}
        <h1>{p.title}</h1>
        <small className="muted">
          {p.happened_on.replaceAll('-', '/')}
          {p.author && ` · ${p.author}`}
        </small>
        <div className="post-reader">
          <RichContent body={p.body} bucket={PHOTO_BUCKET} />
        </div>
        {p.photos.length > 0 && (
          <div className={`post-photos n${Math.min(p.photos.length, 5)}`}>
            {p.photos.map((ph) => (urls[ph] ? <img key={ph} src={urls[ph]} alt="" loading="lazy" /> : null))}
          </div>
        )}
        {p.tags.length > 0 && (
          <div className="post-tags big">
            {p.tags.map((t) => (
              <span key={t} className="post-tag">
                #{t}
              </span>
            ))}
          </div>
        )}
      </article>
    </SiteShell>
  )
}

function NotFound({ links, title }: { links?: Record<string, string>; title?: string }) {
  return (
    <SiteShell title={title} links={links}>
      <div className="center-card">
        <h1>找不到這個頁面</h1>
        <p className="muted">可能還沒公開，或網址有誤。</p>
        <Link to="/site" className="link">
          回首頁
        </Link>
      </div>
    </SiteShell>
  )
}
