import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  CalendarDays,
  Camera,
  Gamepad2,
  Joystick,
  Globe,
  Mail,
  MapPin,
  Megaphone,
  MessageCircle,
  Pencil,
  Play,
  Ticket,
  Trophy,
  Video,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { colorHex } from '../../lib/colors'
import { projectDates } from '../../lib/projects'
import { announcements } from '../../lib/changelog'
import { normalizeBlocks, withSiteText, type Block } from '../../lib/site'
import { PHOTO_BUCKET, useSignedUrls } from '../../lib/receipts'
import { useAuth } from '../../auth/AuthProvider'
import RichContent from '../../components/RichContent'
import MemberLink from '../../components/MemberLink'
import BlockView, { siteImages } from './SiteBlocks'
import { Cover, year, PostCard, UpdateList, type SiteData, type SiteDiscord, type SiteEvent, type SitePost } from './SiteCards'

const linkInfo: { key: string; label: string; icon: typeof Globe }[] = [
  { key: 'discord', label: 'Discord', icon: MessageCircle },
  { key: 'instagram', label: 'Instagram', icon: Camera },
  { key: 'facebook', label: 'Facebook', icon: Globe },
  { key: 'youtube', label: 'YouTube', icon: Video },
  { key: 'website', label: '網站', icon: Globe },
  { key: 'email', label: 'Email', icon: Mail },
]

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
export function useSiteDiscord() {
  const [data, setData] = useState<SiteDiscord | null>(null)
  useEffect(() => {
    supabase.rpc('public_discord').then(({ data }) => setData((data as SiteDiscord | null) ?? null))
  }, [])
  return data
}

/* ---------- 首頁 ---------- */

/** 已發布的排版；undefined＝讀取中。沒執行 0048、還沒發布過或讀取失敗時用預設排版 */
function useSiteLayout(preview: boolean) {
  const [blocks, setBlocks] = useState<{ list: Block[]; draft: boolean }>()
  useEffect(() => {
    let alive = true
    const load = async () => {
      // 草稿只有管理員讀得到，其他人加上 preview 也只會看到已發布的內容
      const draft = preview
        ? ((await supabase.from('site_layouts').select('draft').maybeSingle()).data as { draft: unknown } | null)?.draft
        : null
      const raw = draft ?? (await supabase.rpc('public_site_layout')).data
      if (alive) setBlocks({ list: normalizeBlocks(raw), draft: Boolean(draft) })
    }
    void load()
    return () => {
      alive = false
    }
  }, [preview])
  return blocks
}

export default function SiteHome() {
  const { session, profile, loading } = useAuth()
  const preview = new URLSearchParams(useLocation().search).get('preview') === '1'
  const { data, error } = useSiteData()
  const layout = useSiteLayout(preview && !loading && Boolean(session))
  const discord = useSiteDiscord()
  const blocks = useMemo(() => {
    if (!layout || !data) return []
    return (layout.draft ? layout.list : withSiteText(layout.list, data)).filter((b) => !b.hidden)
  }, [layout, data])
  const urls = useSignedUrls(useMemo(() => siteImages(data, blocks), [data, blocks]), PHOTO_BUCKET)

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
  if (!data || !layout) return <SiteShell>{null}</SiteShell>

  return (
    <SiteShell title={data.title} links={data.links}>
      {blocks.map((b, i) => (
        <BlockView key={b.id} block={b} afterHero={blocks[i - 1]?.type === 'hero'} data={data} discord={discord} urls={urls} />
      ))}
      {!preview && profile?.role === 'admin' && (
        <Link to="/site-editor" className="site-btn site-edit-btn">
          <Pencil size={16} /> 編輯官網
        </Link>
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
