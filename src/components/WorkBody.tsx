import { useState } from 'react'
import { Code2, Play, Smartphone, Video } from 'lucide-react'
import { PHOTO_BUCKET, useSignedUrls } from '../lib/receipts'
import { platformOf, workLinks, youtubeEmbed, type WorkDetail } from '../lib/works'
import MentionText from './MentionText'

/** 作品內容：封面、連結、介紹、影片、截圖。平台的作品面板與官網作品頁共用 */
export default function WorkBody({ work }: { work: WorkDetail }) {
  const [view, setView] = useState<string | null>(null)
  const urls = useSignedUrls([...(work.cover ? [work.cover] : []), ...work.photos], PHOTO_BUCKET)
  const thumbs = useSignedUrls(work.photos, PHOTO_BUCKET, true)
  const embed = youtubeEmbed(work.video_url)
  const links = workLinks(work)
  const people = [work.author && `投稿：${work.author}`, work.credits && `製作：${work.credits}`].filter(Boolean)

  return (
    <div className="work-body">
      {work.cover && urls[work.cover] && <img className="work-cover" src={urls[work.cover]} alt="" />}
      {work.tagline && <p className="site-lead">{work.tagline}</p>}
      {people.length > 0 && <small className="muted">{people.join(' · ')}</small>}
      {(links.length > 0 || work.repo_url || (work.video_url && !embed)) && (
        <div className="work-links">
          {links.map((url) => {
            const name = platformOf(url)
            const Icon = name === 'App Store' || name === 'Google Play' ? Smartphone : Play
            return (
              <a key={url} className="site-btn" href={url} target="_blank" rel="noreferrer noopener">
                <Icon size={16} /> {name ?? '前往遊玩'}
              </a>
            )
          })}
          {work.video_url && !embed && (
            <a className="site-btn ghost" href={work.video_url} target="_blank" rel="noreferrer noopener">
              <Video size={16} /> 影片
            </a>
          )}
          {work.repo_url && (
            <a className="site-btn ghost" href={work.repo_url} target="_blank" rel="noreferrer noopener">
              <Code2 size={16} /> 原始碼
            </a>
          )}
        </div>
      )}
      {work.description && <MentionText className="work-desc" text={work.description} onTagClick={null} />}
      {embed && (
        <iframe
          className="work-video"
          src={embed}
          title={`${work.title} 影片`}
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          allow="encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      )}
      {work.photos.length > 0 && (
        <div className="work-photos">
          {work.photos.map((p, i) =>
            thumbs[p] ? (
              <button key={p} type="button" aria-label={`放大截圖 ${i + 1}`} onClick={() => setView(p)}>
                <img src={thumbs[p]} alt={`${work.title} 截圖 ${i + 1}`} loading="lazy" />
              </button>
            ) : (
              <div key={p} className="skeleton" />
            ),
          )}
        </div>
      )}
      {view && urls[view] && (
        <div className="lightbox" onClick={() => setView(null)}>
          <img src={urls[view]} alt={`${work.title} 截圖`} />
          <div className="lightbox-bar">
            <button type="button" className="ghost small" onClick={() => setView(null)}>
              關閉
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
