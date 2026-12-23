import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ExternalLink, Play, X } from 'lucide-react'
import { useYoutube, videoLength, viewCount, type Video } from '../lib/youtube'
import BrandIcon from './BrandIcon'

const watchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`

/** 官網首頁的 YouTube 影片：觀看次數最多的幾部。還沒同步過時，用播放器顯示頻道最新的影片 */
export default function SiteVideos({
  title,
  limit = 6,
  channel,
  empty,
}: {
  title: (preset: string) => ReactNode
  limit?: number
  /** 頻道網址 */
  channel?: string
  /** 沒執行 0054 時顯示的內容（編輯器用） */
  empty: ReactNode
}) {
  const data = useYoutube()
  const [playing, setPlaying] = useState<Video | null>(null)
  if (!data) return empty
  const videos = data.videos.slice(0, limit)
  return (
    <section className="site-section" id="videos">
      <div className="site-works-head">
        <h2>
          <BrandIcon name="youtube" size={22} /> {title(videos.length ? '熱門影片' : '最新影片')}
        </h2>
        <a
          href={channel ?? `https://www.youtube.com/channel/${data.channel_id}`}
          target="_blank"
          rel="noreferrer noopener"
          className="site-btn small"
        >
          前往頻道 <ExternalLink size={14} />
        </a>
      </div>
      {videos.length ? (
        <div className="site-grid">
          {videos.map((v) => (
            <a
              key={v.id}
              href={watchUrl(v.id)}
              target="_blank"
              rel="noreferrer noopener"
              className="site-card yt-card"
              onClick={(e) => {
                // 按住 Ctrl 等按鍵照常另開分頁；不開放嵌入的影片直接去 YouTube
                if (!v.embeddable || e.ctrlKey || e.metaKey || e.shiftKey) return
                e.preventDefault()
                setPlaying(v)
              }}
            >
              <div className="site-cover">
                {v.thumbnail && <img src={v.thumbnail} alt="" loading="lazy" />}
                <span className="yt-play">
                  <Play size={22} fill="currentColor" />
                </span>
                {v.seconds > 0 && <span className="yt-length">{videoLength(v.seconds)}</span>}
              </div>
              <div className="site-card-body">
                <strong>{v.title}</strong>
                <small className="muted">
                  觀看次數 {viewCount(v.views)} · {new Date(v.published_at).toLocaleDateString('zh-TW')}
                </small>
              </div>
            </a>
          ))}
        </div>
      ) : (
        <iframe
          className="site-video"
          src={`https://www.youtube-nocookie.com/embed/videoseries?list=UU${data.channel_id.slice(2)}`}
          title="夜城 YouTube 頻道最新影片"
          loading="lazy"
          allowFullScreen
        />
      )}
      {playing && <Player video={playing} onClose={() => setPlaying(null)} />}
    </section>
  )
}

function Player({ video, onClose }: { video: Video; onClose: () => void }) {
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('keydown', esc)
      back?.focus()
    }
  }, [onClose])
  return createPortal(
    <div className="modal-backdrop yt-backdrop" onMouseDown={onClose}>
      <div className="modal yt-modal" role="dialog" aria-modal="true" aria-label={video.title} onMouseDown={(e) => e.stopPropagation()}>
        <div className="yt-modal-head">
          <strong>{video.title}</strong>
          <button type="button" className="icon-btn" aria-label="關閉" autoFocus onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        <iframe
          className="site-video"
          src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&playsinline=1`}
          title={video.title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
        <a href={watchUrl(video.id)} target="_blank" rel="noreferrer noopener" className="site-card-cta">
          到 YouTube 觀看 <ExternalLink size={14} />
        </a>
      </div>
    </div>,
    document.body,
  )
}
