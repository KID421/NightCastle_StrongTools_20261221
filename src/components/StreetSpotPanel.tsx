import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ExternalLink, Lock, Pencil } from 'lucide-react'
import Drawer from './Drawer'
import { feedNames, audienceNames, type Feed, type StreetSpot } from '../lib/streetSpots'
import { useSiteData, useSiteDiscord } from '../pages/public/Site'
import { formatDateTime, shortDate } from '../lib/date'
import { releases } from '../lib/changelog'
import { usePublicWorks } from '../lib/works'
import { useYoutube, viewCount } from '../lib/youtube'
import MentionText from './MentionText'
import { plainText } from '../lib/markdown'

interface Item {
  key: string
  title: string
  note?: string
  text?: string | null
  image?: string | null
  /** http 開頭是外部網站，其他是平台裡的頁面 */
  to: string
}

const plain = (s: string | null | undefined) => plainText((s ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
const safe = (url: string) => /^https:\/\//.test(url)

function Row({ item }: { item: Item }) {
  const inside = (
    <>
      {item.image && <img src={item.image} alt="" loading="lazy" />}
      <span>
        <strong>{item.title}</strong>
        {item.note && <small>{item.note}</small>}
        {item.text && <em>{item.text}</em>}
      </span>
      {safe(item.to) && <ExternalLink size={14} />}
    </>
  )
  return safe(item.to) ? (
    <a className="spot-item" href={item.to} target="_blank" rel="noreferrer noopener">
      {inside}
    </a>
  ) : (
    <Link className="spot-item" to={item.to}>
      {inside}
    </Link>
  )
}

function List({ items, empty, more }: { items: Item[] | null; empty: string; more: ReactNode }) {
  if (!items) return <div className="skeleton" style={{ height: 120 }} />
  return (
    <>
      {items.length ? items.slice(0, 6).map((i) => <Row key={i.key} item={i} />) : <p className="muted small-text">{empty}</p>}
      <p className="spot-more">{more}</p>
    </>
  )
}

/** 官網公開資料整理成的清單：活動、文章、投票、問卷 */
function SiteFeed({ feed }: { feed: 'events' | 'news' | 'polls' | 'surveys' }) {
  const { data, error } = useSiteData()
  const discord = useSiteDiscord()
  if (error) return <p className="muted small-text">現在讀不到資料，晚點再來看看。</p>
  if (feed === 'events') {
    const items = data && [
      ...(discord?.events ?? []).map((e) => ({
        key: e.id,
        title: e.name,
        note: `${e.active ? '進行中 · ' : ''}${formatDateTime(e.starts_at)} · Discord 活動`,
        text: plain(e.description).slice(0, 90),
        to: e.url,
      })),
      ...data.upcoming.map((e) => ({
        key: e.id,
        title: e.name,
        note: [e.starts_on ? shortDate(e.starts_on) : '日期未定', e.location, e.reg_slug && '報名中'].filter(Boolean).join(' · '),
        text: e.summary,
        to: e.reg_slug ? `/e/${e.reg_slug}` : `/site/event/${e.id}`,
      })),
    ]
    return <List items={items} empty="目前沒有排定的活動。" more={<Link to="/site">到官網看所有活動</Link>} />
  }
  if (feed === 'news')
    return (
      <List
        items={data && data.posts.map((p) => ({ key: p.id, title: p.title, note: shortDate(p.happened_on), text: plain(p.body).slice(0, 90), to: `/site/post/${p.id}` }))}
        empty="還沒有公開的文章。"
        more={<Link to="/news">到最新消息看更多</Link>}
      />
    )
  if (feed === 'polls')
    return (
      <List
        items={
          data &&
          (data.polls ?? []).map((p) => ({
            key: p.id,
            title: p.title,
            note: `${p.open ? '投票中' : '已結束'} · ${p.total} 人投票${p.open && p.closes_at ? ` · ${formatDateTime(p.closes_at)} 截止` : ''}`,
            text: p.options.map((o) => (o.count === null ? o.label : `${o.label} ${o.count} 票`)).join('、').slice(0, 110),
            to: '/polls',
          }))
        }
        empty="目前沒有公開的投票。"
        more={<Link to="/polls">到投票頁參加</Link>}
      />
    )
  return (
    <List
      items={data && (data.surveys ?? []).map((s) => ({ key: s.id, title: s.title, note: `${s.questions} 題${s.anonymous ? ' · 匿名' : ''}`, text: plain(s.description).slice(0, 90), to: `/s/${s.id}` }))}
      empty="目前沒有開放中的問卷。"
      more={<Link to="/surveys">到問卷頁看看</Link>}
    />
  )
}

function Works() {
  const { works, missing } = usePublicWorks(6)
  return (
    <List
      items={works ? works.map((w) => ({ key: w.id, title: w.title, note: [w.author, w.event].filter(Boolean).join(' · '), text: w.tagline, to: `/site/works/${w.id}` })) : missing ? [] : null}
      empty="還沒有上架的作品。"
      more={<Link to="/works">到作品牆看更多、投稿</Link>}
    />
  )
}

function Videos() {
  const yt = useYoutube()
  return (
    <List
      items={(yt?.videos ?? []).map((v) => ({ key: v.id, title: v.title, note: `觀看 ${viewCount(v.views)} 次`, image: v.thumbnail, to: `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}` }))}
      empty="還沒有影片。"
      more={<Link to="/site">到官網看更多</Link>}
    />
  )
}

function Updates() {
  const items = useMemo(
    () => releases.slice(0, 5).map((r) => ({ key: r.version, title: r.title, note: `v${r.version} · ${shortDate(r.date)}`, text: r.announce?.text ?? r.items[0]?.text, to: '/changelog' })),
    [],
  )
  return <List items={items} empty="還沒有更新紀錄。" more={<Link to="/changelog">看完整的開發日誌</Link>} />
}

function FeedList({ feed }: { feed: Feed }) {
  if (feed === 'none') return null
  return (
    <section className="spot-feed">
      <h3>{feedNames[feed]}</h3>
      {feed === 'works' ? <Works /> : feed === 'videos' ? <Videos /> : feed === 'updates' ? <Updates /> : <SiteFeed feed={feed} />}
    </section>
  )
}

/** 佈告欄的內容：介紹、管理員放的連結、平台上相關的資訊，以及前往 Discord */
export default function StreetSpotPanel({ spot, onEdit, onClose }: { spot: StreetSpot; onEdit?: () => void; onClose: () => void }) {
  return (
    <Drawer
      title={
        <span className="spot-title">
          <span className="spot-emoji">{spot.emoji}</span>
          <span>
            <small className="muted">{spot.zone_name}</small>
            {spot.name}
          </span>
        </span>
      }
      onClose={onClose}
      footer={
        <>
          {spot.url && safe(spot.url) && (
            <a className="btn spot-go" href={spot.url} target="_blank" rel="noreferrer noopener">
              <ExternalLink size={15} /> 到 Discord 看
            </a>
          )}
          {onEdit && (
            <button className="ghost" onClick={onEdit}>
              <Pencil size={14} /> 編輯
            </button>
          )}
        </>
      }
    >
      {(spot.locked || spot.nsfw) && (
        <p className="spot-lock">
          <Lock size={14} />
          {spot.nsfw ? '這是 Discord 上的 18+ 頻道，未滿 18 歲請勿進入。' : '這個頻道有權限限制，沒有身分組的人點過去會看不到。'}
        </p>
      )}
      {spot.intro && <MentionText className="spot-intro" text={spot.intro} onTagClick={null} />}
      {spot.links.length > 0 && (
        <section className="spot-feed">
          <h3>精選</h3>
          {spot.links.map((l, i) => {
            const to = safe(l.url) ? l.url : spot.url
            return to ? <Row key={i} item={{ key: String(i), title: l.title, to }} /> : <p key={i}>{l.title}</p>
          })}
        </section>
      )}
      <FeedList feed={spot.feed} />
      {onEdit && spot.audience && (
        <p className="muted small-text">
          誰看得到：{audienceNames[spot.audience]}
          {!spot.channel_id && !spot.own_url && '。還沒對應到頻道，連結先開夜城伺服器首頁；下次 Discord 同步後會自動補上'}
        </p>
      )}
    </Drawer>
  )
}
