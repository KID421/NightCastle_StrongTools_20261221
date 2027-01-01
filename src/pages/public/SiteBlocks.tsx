import { useLayoutEffect, useMemo, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ChevronDown, ClipboardList, Gamepad2, Megaphone, MessageCircle, Play, Users, Vote } from 'lucide-react'
import { isStaff } from '../../lib/supabase'
import { announcements } from '../../lib/changelog'
import { PHOTO_BUCKET, useSignedUrls } from '../../lib/receipts'
import { isBuiltin, siteHref, type Block, type BlockItem } from '../../lib/site'
import { siteLinks } from '../../lib/siteLinks'
import { youtubeEmbed } from '../../lib/works'
import { useAuth } from '../../auth/AuthProvider'
import BrandIcon from '../../components/BrandIcon'
import CoverPicker from '../../components/CoverPicker'
import MemberLink from '../../components/MemberLink'
import RichContent from '../../components/RichContent'
import SausageBoard from '../../components/SausageBoard'
import SiteVideos from '../../components/SiteVideos'
import SiteWorks from '../../components/SiteWorks'
import StreetEventBoard from '../../components/StreetEventBoard'
import { DiscordEventCard, EventCard, PollCard, PostCard, SurveyCard, UpdateList, type SiteData, type SiteDiscord } from './SiteCards'
import MentionText from '../../components/MentionText'

/** 編輯器才會傳：有它的時候文字可以直接點著改，空的區塊也會顯示提示 */
export interface BlockEdit {
  /** 區塊名稱，空的時候用來提示 */
  name: string
  /** field 相同的連續修改會併成一次復原 */
  patch: (p: Partial<Block>, field?: string) => void
  /** 文字區塊選取時的圖文編輯器 */
  rich: ReactNode
}

interface BlockProps {
  block: Block
  data: SiteData
  discord: SiteDiscord | null
  urls: Record<string, string>
  /** 前一個區塊是主視覺（主視覺下方已經有留白） */
  afterHero?: boolean
  edit?: BlockEdit
}

/** 這一頁要換成限時網址的所有圖片 */
const only = (list: (string | null | undefined)[]) => list.filter((c): c is string => Boolean(c))

/** 首頁所有圖片的網址：卡片與相簿用縮圖，主視覺和單張大圖用原圖 */
export function useSiteUrls(data: SiteData | null, blocks: Block[]) {
  const small = useMemo(
    () =>
      only([
        ...[...(data?.upcoming ?? []), ...(data?.past ?? []), ...(data?.posts ?? []), ...(data?.surveys ?? [])].map((x) => x.cover),
        ...blocks.flatMap((b) => (b.items ?? []).map((i) => i.image)),
      ]),
    [data, blocks],
  )
  const big = useMemo(() => only(blocks.map((b) => b.image)), [blocks])
  const thumbs = useSignedUrls(small, PHOTO_BUCKET, true)
  const full = useSignedUrls(big, PHOTO_BUCKET)
  return useMemo(() => ({ ...thumbs, ...full }), [thumbs, full])
}

/** 文字：看的時候就是文字，編輯時可以直接打字 */
function T({
  value,
  onChange,
  onBlur,
  placeholder,
  multiline,
  md = multiline,
  noLinks,
}: {
  value: string | undefined
  onChange?: (v: string) => void
  onBlur?: () => void
  placeholder?: string
  multiline?: boolean
  /** 說明文字支援 Markdown，標題和按鈕不支援 */
  md?: boolean
  noLinks?: boolean
}) {
  if (!onChange) return md ? <MentionText inline={!multiline} text={value} onTagClick={null} noLinks={noLinks} /> : <>{value}</>
  return <EditableText value={value ?? ''} onChange={onChange} onBlur={onBlur} placeholder={placeholder} multiline={multiline} />
}

function EditableText({
  value,
  onChange,
  onBlur,
  placeholder,
  multiline,
}: {
  value: string
  onChange: (v: string) => void
  onBlur?: () => void
  placeholder?: string
  multiline?: boolean
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const shown = useRef<string | null>(null)
  // 只有外面改了內容（復原、右側面板）才重寫，打字時不動游標
  useLayoutEffect(() => {
    if (!ref.current || shown.current === value) return
    ref.current.textContent = value
    shown.current = value
  }, [value])
  return (
    <span
      ref={ref}
      className="se-text"
      contentEditable="plaintext-only"
      role="textbox"
      aria-label={placeholder}
      aria-multiline={multiline}
      data-placeholder={placeholder}
      spellCheck={false}
      onInput={(e) => {
        const el = e.currentTarget
        const text = (el.textContent ?? '').replace(/\u00a0/g, ' ')
        // 刪光之後瀏覽器會留一個換行，清掉才會出現提示文字
        const v = multiline ? (text === '\n' ? '' : text) : text.replace(/\s*\n\s*/g, ' ')
        if (!v && el.textContent) el.textContent = ''
        else if (v !== text) el.textContent = v
        shown.current = v
        onChange(v)
      }}
      onBlur={onBlur}
      onKeyDown={(e: KeyboardEvent<HTMLSpanElement>) => {
        if (e.key === 'Enter' && !multiline && !e.nativeEvent.isComposing) {
          e.preventDefault()
          e.currentTarget.blur()
        }
      }}
    />
  )
}

/** 按鈕或卡片的連結：站內頁面直接跳，需要登入的頁面會先帶去登入 */
function SmartLink({ href, className, children }: { href: string | undefined; className: string; children: ReactNode }) {
  const to = siteHref(href)
  if (!to) return <div className={className}>{children}</div>
  if (to.kind === 'out')
    return (
      <a href={to.url} target="_blank" rel="noreferrer noopener" className={className}>
        {children}
      </a>
    )
  if (/^\/(e|r|s|my|site)(\/|\?|$)/.test(to.url))
    return (
      <Link to={to.url} className={className}>
        {children}
      </Link>
    )
  return (
    <MemberLink to={to.url} className={className}>
      {children}
    </MemberLink>
  )
}

/** 區塊圖片：編輯時還沒有圖就顯示上傳框 */
function Pic({
  path,
  urls,
  alt = '',
  edit,
  onPick,
  aspect,
}: {
  path: string | null | undefined
  urls: Record<string, string>
  alt?: string
  edit: boolean
  onPick: (p: string | null) => void
  aspect?: string
}) {
  if (path) return urls[path] ? <img src={urls[path]} alt={alt} loading="lazy" /> : <div className="skeleton" />
  if (!edit) return null
  return (
    <div data-edit-ui className="se-pic">
      <CoverPicker value={null} folder="site" label="上傳圖片" aspect={aspect} onChange={onPick} />
    </div>
  )
}

const streetIntro = '用自己的 Discord 頭像走進夜城小鎮，過橋、爬樓梯、收集星星，遇見其他在線的成員。'

const goTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })

export default function BlockView(props: BlockProps) {
  const { block: b, edit } = props
  // 只有自己會讀資料的區塊可能整塊不顯示，編輯時用 :empty 顯示提示
  return (
    <div
      className={`site-block ${b.bg ? `bg-${b.bg}` : ''} ${b.align === 'center' ? 'center' : ''}`}
      data-empty={edit ? `${edit.name}：目前沒有內容，訪客看不到這一區` : undefined}
    >
      <BlockBody {...props} />
    </div>
  )
}

function BlockBody({ block: b, data, discord, urls, afterHero, edit }: BlockProps) {
  const { session, profile } = useAuth()
  const set = (field: 'title' | 'body' | 'label') => (edit ? (v: string) => edit.patch({ [field]: v }, field) : undefined)

  /** 標題：內建區塊清空就回到原本的標題，自訂區塊清空就不顯示 */
  const title = (preset?: string) => (
    <T
      value={edit ? (b.title ?? preset) : b.title || preset}
      onChange={set('title')}
      onBlur={() => preset && b.title?.trim() === '' && edit?.patch({ title: undefined })}
      placeholder={preset ?? '標題（可留空）'}
    />
  )
  const heading = (preset?: string, icon?: ReactNode) =>
    edit || preset || b.title ? (
      <h2>
        {icon}
        {edit || b.title ? title(preset) : preset}
      </h2>
    ) : null

  /** 編輯時，沒有資料的區塊留一個位置 */
  const nothing = (preset: string, text: string, icon?: ReactNode) =>
    edit ? (
      <section className="site-section">
        {heading(preset, icon)}
        <p className="muted site-staff-note">{text}，訪客看不到這一區。</p>
      </section>
    ) : null

  const items = b.items ?? []
  const setItem = (id: string, p: Partial<BlockItem>, field?: string) =>
    edit?.patch({ items: items.map((x) => (x.id === id ? { ...x, ...p } : x)) }, field && `${id}.${field}`)
  const itemText = (x: BlockItem, field: 'title' | 'body', placeholder: string) => (
    <T
      value={x[field]}
      onChange={edit ? (v) => setItem(x.id, { [field]: v }, field) : undefined}
      placeholder={placeholder}
      multiline={field === 'body'}
      noLinks={Boolean(siteHref(x.href))}
    />
  )

  switch (b.type) {
    case 'hero': {
      const events = data.upcoming.length + (discord?.events.length ?? 0)
      const bg = b.image ? urls[b.image] : null
      return (
        <section className={`site-hero ${bg ? 'has-bg' : ''}`} style={bg ? { backgroundImage: `url("${bg}")` } : undefined}>
          {b.logo !== false && <img className="site-hero-logo" src="./icons/logo-224.webp" alt="" />}
          <h1>
            <T value={b.title} onChange={set('title')} placeholder="官網名稱" />
          </h1>
          {(edit || b.body) && (
            <p className="site-tagline">
              <T value={b.body} onChange={set('body')} placeholder="一句標語" md />
            </p>
          )}
          {b.counts !== false && discord?.members != null && (
            <p className="site-counts">
              <span>
                <Users size={15} /> {discord.members.toLocaleString('zh-TW')} 位 Discord 成員
              </span>
            </p>
          )}
          <div className="row-center wrap">
            {b.label && siteHref(b.href) && (
              <SmartLink href={b.href} className="site-btn">
                {b.label}
              </SmartLink>
            )}
            {b.buttons !== false && (
              <>
                {data.links.discord && (
                  <a className="site-btn" href={data.links.discord} target="_blank" rel="noreferrer noopener">
                    <MessageCircle size={16} /> 加入 Discord
                  </a>
                )}
                {events > 0 && (
                  <a className="site-btn ghost" href="#upcoming" onClick={(e) => (e.preventDefault(), goTo('upcoming'))}>
                    近期活動
                  </a>
                )}
                {data.polls?.some((p) => p.open) && (
                  <a className="site-btn ghost" href="#polls" onClick={(e) => (e.preventDefault(), goTo('polls'))}>
                    <Vote size={16} /> 參加投票
                  </a>
                )}
              </>
            )}
          </div>
        </section>
      )
    }

    case 'events_street':
      return (
        <StreetEventBoard className={`site-section ${afterHero ? 'first' : ''}`} title={title('夜城街道活動')}>
          <MemberLink to="/street" className="site-btn">
            <Play size={16} /> {session ? '前往街道' : '登入參加'}
          </MemberLink>
        </StreetEventBoard>
      )

    case 'about':
      if (!b.body && !edit) return null
      return (
        <section className="site-section site-about" id="about">
          {heading('關於我們')}
          <div className="site-md">
            <T value={b.body} onChange={set('body')} placeholder="介紹夜城是什麼樣的社群、平常辦哪些活動…（留空就不顯示）" multiline />
          </div>
        </section>
      )

    case 'upcoming': {
      const cards = [
        ...data.upcoming.map((e) => <EventCard key={e.id} e={e} url={e.cover ? urls[e.cover] : undefined} />),
        ...(discord?.events ?? []).map((e) => <DiscordEventCard key={e.id} e={e} />),
      ]
      return (
        <section className="site-section" id="upcoming">
          {heading('近期活動')}
          {cards.length === 0 ? (
            <p className="muted">目前沒有公開的活動，歡迎加入 Discord 追蹤最新消息。</p>
          ) : (
            <div className="site-grid">{cards.slice(0, b.limit)}</div>
          )}
        </section>
      )
    }

    case 'videos':
      return (
        <SiteVideos
          title={title}
          limit={b.limit}
          channel={data.links.youtube}
          empty={nothing('熱門影片', '還不能顯示影片：請先執行 0054_youtube 的 SQL', <BrandIcon name="youtube" size={22} />)}
        />
      )

    case 'polls': {
      const icon = <Vote size={20} />
      if (data.polls?.length)
        return (
          <section className="site-section" id="polls">
            {heading('投票', icon)}
            <div className="site-grid">
              {data.polls.slice(0, b.limit).map((p) => (
                <PollCard key={p.id} p={p} />
              ))}
            </div>
          </section>
        )
      if (!edit && !isStaff(profile?.role)) return null
      return (
        <section className="site-section">
          {heading('投票', icon)}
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
      )
    }

    case 'surveys': {
      const icon = <ClipboardList size={20} />
      if (!data.surveys?.length) return nothing('問卷調查', '目前沒有公開的問卷', icon)
      return (
        <section className="site-section" id="surveys">
          {heading('問卷調查', icon)}
          <div className="site-grid">
            {data.surveys.slice(0, b.limit).map((s) => (
              <SurveyCard key={s.id} s={s} url={s.cover ? urls[s.cover] : undefined} />
            ))}
          </div>
        </section>
      )
    }

    case 'works':
      return <SiteWorks title={title('成員作品')} limit={b.limit} />

    case 'street':
      return (
        <section className="site-section" id="street">
          <div className="site-game">
            <Gamepad2 size={40} />
            <div>
              {heading('夜城街道')}
              <p>
                <T
                  value={edit ? (b.body ?? streetIntro) : b.body || streetIntro}
                  onChange={set('body')}
                  onBlur={() => b.body?.trim() === '' && edit?.patch({ body: undefined })}
                  placeholder="介紹文字"
                  md
                />
              </p>
            </div>
            <MemberLink to="/street" className="site-btn">
              <Play size={16} /> {session ? '開始玩' : '登入開始玩'}
            </MemberLink>
          </div>
        </section>
      )

    case 'sausage':
      return <SausageBoard site title={title('🌭 香腸排行榜')} />

    case 'posts':
      if (!data.posts.length) return nothing('最新文章', '目前沒有公開的文章')
      return (
        <section className="site-section" id="posts">
          {heading('最新文章')}
          <div className="site-posts">
            {data.posts.slice(0, b.limit).map((p) => (
              <PostCard key={p.id} p={p} url={p.cover ? urls[p.cover] : undefined} />
            ))}
          </div>
        </section>
      )

    case 'past':
      if (!data.past.length) return nothing('活動回顧', '目前沒有公開而且已結束的活動')
      return (
        <section className="site-section" id="past">
          {heading('活動回顧')}
          <div className="site-grid">
            {data.past.slice(0, b.limit).map((e) => (
              <EventCard key={e.id} e={e} url={e.cover ? urls[e.cover] : undefined} past />
            ))}
          </div>
        </section>
      )

    case 'updates': {
      const icon = <Megaphone size={20} />
      if (!announcements.length) return nothing('版本更新', '還沒有公告', icon)
      const limit = b.limit ?? 3
      return (
        <section className="site-section" id="updates">
          {heading('版本更新', icon)}
          <UpdateList items={announcements.slice(0, limit)} />
          {announcements.length > limit && (
            <Link to="/site/updates" className="site-card-cta">
              看全部更新 <ArrowRight size={14} />
            </Link>
          )}
        </section>
      )
    }

    case 'social': {
      const links = siteLinks.filter((l) => l.social && data.links[l.key])
      if (!links.length) return nothing('追蹤夜城', '還沒填社群連結，請到「通知設定」的公開官網填寫')
      return (
        <section className="site-section" id="social">
          {heading('追蹤夜城')}
          <div className="site-social">
            {links.map((l) => (
              <a key={l.key} href={data.links[l.key]} target="_blank" rel="noreferrer noopener" className={`site-social-link ${l.key}`}>
                <span className="site-social-icon">
                  <BrandIcon name={l.key} size={22} />
                </span>
                <span>
                  <strong>{l.label}</strong>
                  <small className="muted">{l.hint}</small>
                </span>
              </a>
            ))}
          </div>
        </section>
      )
    }

    /* ---------- 自訂區塊 ---------- */
    case 'text':
      if (!b.html && !edit) return null
      return (
        <section className="site-section site-text">
          {edit?.rich ??
            (b.html ? (
              <RichContent body={b.html} bucket={PHOTO_BUCKET} />
            ) : (
              <p className="muted site-staff-note">點這裡開始寫文字，也可以插入圖片與影片。</p>
            ))}
        </section>
      )

    case 'image':
      if (!b.image && !edit) return null
      return (
        <section className="site-section">
          <figure className={`site-figure ${b.size ?? 'l'}`}>
            <SmartLink href={edit ? undefined : b.href} className="site-figure-img">
              <Pic path={b.image} urls={urls} alt={b.alt ?? b.body} edit={!!edit} onPick={(image) => edit?.patch({ image })} />
            </SmartLink>
            {(edit || b.body) && (
              <figcaption className="muted">
                <T value={b.body} onChange={set('body')} placeholder="圖片說明（可留空）" md />
              </figcaption>
            )}
          </figure>
        </section>
      )

    case 'split':
      return (
        <section className={`site-section site-split ${b.side === 'right' ? 'right' : ''} ${b.image || edit ? '' : 'no-image'}`}>
          {(b.image || edit) && (
            <div className="site-split-img">
              <Pic path={b.image} urls={urls} alt={b.alt} edit={!!edit} onPick={(image) => edit?.patch({ image })} aspect="4 / 3" />
            </div>
          )}
          <div className="site-split-text">
            {heading()}
            <div className="site-md">
              <T value={b.body} onChange={set('body')} placeholder="介紹文字" multiline />
            </div>
            <BlockButton block={b} edit={edit} />
          </div>
        </section>
      )

    case 'cards':
      return (
        <section className="site-section">
          {heading()}
          <div className="site-grid">
            {items.map((x) => (
              <SmartLink key={x.id} href={edit ? undefined : x.href} className={`site-card ${siteHref(x.href) ? '' : 'static'}`}>
                {(x.image || edit) && (
                  <div className={x.image ? 'site-cover' : ''}>
                    <Pic path={x.image} urls={urls} edit={!!edit} onPick={(image) => setItem(x.id, { image })} aspect="16 / 5" />
                  </div>
                )}
                <div className="site-card-body">
                  {(edit || x.title) && <strong>{itemText(x, 'title', '卡片標題')}</strong>}
                  {(edit || x.body) && <div className="site-pre site-md">{itemText(x, 'body', '說明')}</div>}
                  {siteHref(x.href) && (
                    <span className="site-card-cta">
                      了解更多 <ArrowRight size={14} />
                    </span>
                  )}
                </div>
              </SmartLink>
            ))}
          </div>
        </section>
      )

    case 'gallery': {
      const photos = items.filter((x) => x.image)
      if (!photos.length && !edit) return null
      return (
        <section className="site-section">
          {heading()}
          {photos.length ? (
            <div className="site-gallery">
              {photos.map((x) => (
                <figure key={x.id}>
                  <Pic path={x.image} urls={urls} alt={x.title} edit={false} onPick={() => {}} />
                  {x.title && <figcaption>{x.title}</figcaption>}
                </figure>
              ))}
            </div>
          ) : (
            <p className="muted site-staff-note">在設定面板加入照片。</p>
          )}
        </section>
      )
    }

    case 'video': {
      const src = youtubeEmbed(b.href ?? null)
      if (!src && !edit) return null
      return (
        <section className="site-section">
          {heading()}
          {src ? (
            <iframe className="site-video" src={src} title={b.title || '影片'} loading="lazy" allowFullScreen />
          ) : (
            <p className="muted site-staff-note">在設定面板貼上 YouTube 影片網址。</p>
          )}
        </section>
      )
    }

    case 'cta':
      return (
        <section className="site-section site-cta">
          {heading()}
          {(edit || b.body) && (
            <div className="site-md">
              <T value={b.body} onChange={set('body')} placeholder="說明文字" multiline />
            </div>
          )}
          <BlockButton block={b} edit={edit} />
        </section>
      )

    case 'faq':
      return (
        <section className="site-section">
          {heading()}
          <div className="site-faq">
            {items.map((x) =>
              edit ? (
                <div key={x.id} className="site-faq-item">
                  <strong>{itemText(x, 'title', '問題')}</strong>
                  <div className="site-md">{itemText(x, 'body', '回答')}</div>
                </div>
              ) : (
                <details key={x.id} className="site-faq-item">
                  <summary>
                    {x.title}
                    <ChevronDown size={16} />
                  </summary>
                  <MentionText className="site-md" text={x.body} onTagClick={null} />
                </details>
              ),
            )}
          </div>
        </section>
      )

    case 'divider':
      return <hr className={`site-divider ${b.size ?? 'm'}`} />

    default:
      // 之後加了新的內建區塊卻忘記畫，型別檢查會在這裡報錯
      return isBuiltin(b.type) ? null : (b.type satisfies never)
  }
}

/** 區塊的按鈕：沒有填連結時，訪客看不到 */
function BlockButton({ block: b, edit }: { block: Block; edit?: BlockEdit }) {
  const ok = Boolean(siteHref(b.href))
  if (edit)
    return (
      <span className={`site-btn ${ok ? '' : 'unset'}`} title={ok ? undefined : '還沒有設定連結，訪客看不到這個按鈕'}>
        <T value={b.label} onChange={(v) => edit.patch({ label: v }, 'label')} placeholder="按鈕文字" />
      </span>
    )
  if (!b.label || !ok) return null
  return (
    <SmartLink href={b.href} className="site-btn">
      {b.label}
    </SmartLink>
  )
}
