import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Camera,
  ClipboardList,
  Gamepad2,
  Joystick,
  Globe,
  Mail,
  MapPin,
  Megaphone,
  MessageCircle,
  Play,
  Ticket,
  Trophy,
  Users,
  Video,
  Vote,
} from 'lucide-react'
import { isStaff, supabase } from '../../lib/supabase'
import { colorHex } from '../../lib/colors'
import { projectDates } from '../../lib/projects'
import { announcements } from '../../lib/changelog'
import { excerpt } from '../../lib/richtext'
import { PHOTO_BUCKET, useSignedUrls } from '../../lib/receipts'
import { useAuth } from '../../auth/AuthProvider'
import RichContent from '../../components/RichContent'
import SausageBoard from '../../components/SausageBoard'
import SiteWorks from '../../components/SiteWorks'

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
interface SiteSurvey {
  id: string
  title: string
  description: string | null
  cover: string | null
  audience: 'public' | 'community'
  anonymous: boolean
  closes_at: string | null
  questions: number
}
interface SitePoll {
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
interface SiteData {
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
interface SiteDiscord {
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

const linkInfo: { key: string; label: string; icon: typeof Globe }[] = [
  { key: 'discord', label: 'Discord', icon: MessageCircle },
  { key: 'instagram', label: 'Instagram', icon: Camera },
  { key: 'facebook', label: 'Facebook', icon: Globe },
  { key: 'youtube', label: 'YouTube', icon: Video },
  { key: 'website', label: '網站', icon: Globe },
  { key: 'email', label: 'Email', icon: Mail },
]

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

const year = (e: { starts_on: string | null }) => (e.starts_on ? e.starts_on.slice(0, 4) : '')

/** 連到需要登入的頁面：沒登入就先登入，登入後直接到那一頁 */
export function MemberLink({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  const { session } = useAuth()
  return (
    <Link
      to={session ? to : '/login'}
      className={className}
      onClick={() => {
        if (!session) localStorage.setItem('nc_after_login', to)
      }}
    >
      {children}
    </Link>
  )
}

/** 官網共用外框：品牌、導覽、夥伴登入、頁尾 */
export function SiteShell({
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
        <MemberLink to="/street" className="site-nav-link">
          <Gamepad2 size={16} /> 遊戲
        </MemberLink>
        <Link to="/site/works" className="site-nav-link">
          <Joystick size={16} /> 作品
        </Link>
        <Link to="/my" className="site-nav-link">
          <Ticket size={16} /> 我的報名
        </Link>
        <Link to="/site/updates" className="site-nav-link">
          <Megaphone size={16} /> 更新
        </Link>
        <Link to={session ? '/' : '/login'} className="site-login">
          {session ? '回到工作區' : '登入'}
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
          © {new Date().getFullYear()} {title ?? '夜城'} · <Link to="/site/privacy">隱私權政策</Link>
        </small>
      </footer>
    </div>
  )
}

export function useSiteData() {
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

/** 沒執行 0035 或沒開同步時回傳 null */
function useSiteDiscord() {
  const [data, setData] = useState<SiteDiscord | null>(null)
  useEffect(() => {
    supabase.rpc('public_discord').then(({ data }) => setData((data as SiteDiscord | null) ?? null))
  }, [])
  return data
}

function DiscordEventCard({ e }: { e: SiteDiscord['events'][number] }) {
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
        {e.description && <p className="site-clamp">{e.description}</p>}
        <span className="site-card-cta">
          到 Discord 查看{e.interested > 0 && `（${e.interested} 人有興趣）`} <ArrowRight size={14} />
        </span>
      </div>
    </a>
  )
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

function PollCard({ p }: { p: SitePoll }) {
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
        {p.description && <p className="site-clamp">{p.description}</p>}
        <ul className="site-poll">
          {p.options.map((o, i) => (
            <li key={i} className={!p.open && o.count === max ? 'win' : ''}>
              {o.count !== null && <span className="site-poll-fill" style={{ width: `${(o.count / max) * 100}%` }} />}
              <span>{o.label}</span>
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

function SurveyCard({ s, url }: { s: SiteSurvey; url?: string }) {
  const { session } = useAuth()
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
        {s.description && <p className="site-clamp">{s.description}</p>}
        <span className="site-card-cta">
          {s.audience === 'community' && !session ? '登入後填寫' : '填寫問卷'} <ArrowRight size={14} />
        </span>
      </div>
    </Link>
  )
}

function UpdateList({ items }: { items: typeof announcements }) {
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

/* ---------- 首頁 ---------- */
export default function SiteHome() {
  const { session, profile } = useAuth()
  const { data, error } = useSiteData()
  const discord = useSiteDiscord()
  const dcEvents = discord?.events ?? []
  const covers = useMemo(
    () =>
      [...(data?.upcoming ?? []), ...(data?.past ?? []), ...(data?.posts ?? []), ...(data?.surveys ?? [])]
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
        {discord?.members != null && (
          <p className="site-counts">
            <span>
              <Users size={15} /> {discord.members.toLocaleString('zh-TW')} 位 Discord 成員
            </span>
          </p>
        )}
        <div className="row-center wrap">
          {data.links.discord && (
            <a className="site-btn" href={data.links.discord} target="_blank" rel="noreferrer noopener">
              <MessageCircle size={16} /> 加入 Discord
            </a>
          )}
          {data.upcoming.length + dcEvents.length > 0 && (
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
          {data.polls?.some((p) => p.open) && (
            <a
              className="site-btn ghost"
              href="#polls"
              onClick={(e) => (
                e.preventDefault(),
                document.getElementById('polls')?.scrollIntoView({ behavior: 'smooth' })
              )}
            >
              <Vote size={16} /> 參加投票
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
        {data.upcoming.length + dcEvents.length === 0 ? (
          <p className="muted">目前沒有公開的活動，歡迎加入 Discord 追蹤最新消息。</p>
        ) : (
          <div className="site-grid">
            {data.upcoming.map((e) => (
              <EventCard key={e.id} e={e} url={e.cover ? urls[e.cover] : undefined} />
            ))}
            {dcEvents.map((e) => (
              <DiscordEventCard key={e.id} e={e} />
            ))}
          </div>
        )}
      </section>

      {data.polls && data.polls.length > 0 && (
        <section className="site-section" id="polls">
          <h2>
            <Vote size={20} /> 投票
          </h2>
          <div className="site-grid">
            {data.polls.map((p) => (
              <PollCard key={p.id} p={p} />
            ))}
          </div>
        </section>
      )}

      {!data.polls?.length && isStaff(profile?.role) && (
        <section className="site-section">
          <h2>
            <Vote size={20} /> 投票
          </h2>
          <p className="muted site-staff-note">
            {data.polls
              ? '目前沒有公開的投票，所以訪客看不到這一區。到投票頁按「公開到官網」就會出現。'
              : '投票還不能顯示：請管理員先執行 0030_site_surveys_polls 的 SQL。'}
            （這段提示只有夥伴看得到）{' '}
            <Link to="/polls" className="link">
              前往投票頁
            </Link>
          </p>
        </section>
      )}

      {data.surveys && data.surveys.length > 0 && (
        <section className="site-section" id="surveys">
          <h2>
            <ClipboardList size={20} /> 問卷調查
          </h2>
          <div className="site-grid">
            {data.surveys.map((s) => (
              <SurveyCard key={s.id} s={s} url={s.cover ? urls[s.cover] : undefined} />
            ))}
          </div>
        </section>
      )}

      <SiteWorks />

      <section className="site-section">
        <div className="site-game">
          <Gamepad2 size={40} />
          <div>
            <h2>夜城街道</h2>
            <p>用自己的 Discord 頭像走進夜城，跳平台、收集星星，遇見其他在線的成員。</p>
          </div>
          <MemberLink to="/street" className="site-btn">
            <Play size={16} /> {session ? '開始玩' : '登入開始玩'}
          </MemberLink>
        </div>
      </section>

      <SausageBoard site />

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

      {announcements.length > 0 && (
        <section className="site-section">
          <h2>
            <Megaphone size={20} /> 版本更新
          </h2>
          <UpdateList items={announcements.slice(0, 3)} />
          {announcements.length > 3 && (
            <Link to="/site/updates" className="site-card-cta">
              看全部更新 <ArrowRight size={14} />
            </Link>
          )}
        </section>
      )}
    </SiteShell>
  )
}

/* ---------- 版本更新公告 ---------- */
export function SiteUpdatesPage() {
  const site = useSiteData()
  useEffect(() => {
    document.title = '版本更新｜夜城'
  }, [])
  return (
    <SiteShell title={site.data?.title} links={site.data?.links}>
      <Link to="/site" className="site-back">
        <ArrowLeft size={15} /> 回首頁
      </Link>
      <section className="site-section first">
        <h2>
          <Megaphone size={20} /> 版本更新
        </h2>
        <UpdateList items={announcements} />
      </section>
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

export function NotFound({ links, title }: { links?: Record<string, string>; title?: string }) {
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
