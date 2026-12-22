import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Gamepad2 } from 'lucide-react'
import { PHOTO_BUCKET, useSignedUrls } from '../lib/receipts'
import type { WorkSummary } from '../lib/works'

/** 作品卡片牆，平台與官網共用。filter：作品來自兩個以上的活動時，顯示活動篩選 */
export default function WorksGrid<T extends WorkSummary>({
  works,
  linkTo,
  badge,
  filter,
}: {
  works: T[]
  linkTo: (w: T) => string
  badge?: (w: T) => ReactNode
  filter?: boolean
}) {
  const [picked, setPicked] = useState<string | null>(null)
  const urls = useSignedUrls(
    works.map((w) => w.cover).filter((c): c is string => Boolean(c)),
    PHOTO_BUCKET,
  )
  const events = useMemo(() => [...new Set(works.map((w) => w.event).filter((e): e is string => Boolean(e)))], [works])
  // 選到的活動可能因為資料更新而消失
  const event = picked && events.includes(picked) ? picked : null
  const shown = event ? works.filter((w) => w.event === event) : works

  return (
    <>
      {filter && events.length > 1 && (
        <div className="work-filter" role="group" aria-label="依活動篩選">
          {[null, ...events].map((e) => (
            <button key={e ?? ''} className={`small ${e === event ? '' : 'ghost'}`} aria-pressed={e === event} onClick={() => setPicked(e)}>
              {e ?? '全部'}
            </button>
          ))}
        </div>
      )}
      <div className="site-grid">
        {shown.map((w) => (
          <Link key={w.id} to={linkTo(w)} className="site-card work-card">
            <div className="site-cover">
              {w.cover && urls[w.cover] ? <img src={urls[w.cover]} alt="" loading="lazy" /> : <Gamepad2 size={44} />}
              {badge?.(w)}
            </div>
            <div className="site-card-body">
              {w.event && <small className="muted">{w.event}</small>}
              <strong>{w.title}</strong>
              {w.tagline && <p>{w.tagline}</p>}
              <small className="muted work-by">{w.credits || w.author || '夜城成員'}</small>
              <span className="site-card-cta">
                看作品 <ArrowRight size={14} />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </>
  )
}
